import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { DocumentCategory, DocumentStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const documentRouter = Router();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
  'text/markdown',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function hasValidMagicBytes(mime: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (mime === 'application/pdf') return buf.subarray(0, 4).toString('ascii') === '%PDF';
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'text/plain' || mime === 'text/markdown') {
    // Reject PE/ELF/Mach-O executables disguised as text
    const isExe = (buf[0] === 0x4d && buf[1] === 0x5a) || (buf[0] === 0x7f && buf[1] === 0x45);
    return !isExe;
  }
  return false;
}

documentRouter.use(requireAuth, requireTenant);

documentRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    const where: Record<string, unknown> = {
      organizationId: orgId,
      status: { not: DocumentStatus.DELETED },
    };
    if (!isHrOrAdmin) {
      where.OR = [
        { employeeId: req.auth!.employeeId ?? '__none__' },
        { category: DocumentCategory.POLICY },
      ];
    }

    const documents = await prisma.document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ documents });
  } catch (err) {
    next(err);
  }
});

documentRouter.post(
  '/upload',
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const file = req.file;
      if (!file) throw new BadRequestError('File is required.');
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        throw new BadRequestError('Unsupported file type. Allowed: PDF, PNG, JPEG, TXT, MD.');
      }
      if (!hasValidMagicBytes(file.mimetype, file.buffer)) {
        throw new BadRequestError('File content does not match its declared MIME type.');
      }

      const input = z
        .object({
          title: z.string().min(2).max(150),
          category: z.nativeEnum(DocumentCategory).default(DocumentCategory.OTHER),
          employeeId: z.string().optional(),
        })
        .parse(req.body);

      const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
      const targetEmployeeId = isHrOrAdmin && input.employeeId ? input.employeeId : req.auth!.employeeId;

      const bucket =
        input.category === DocumentCategory.POLICY
          ? env.SUPABASE_POLICY_BUCKET
          : input.category === DocumentCategory.PAYSLIP
          ? env.SUPABASE_PAYSLIP_BUCKET
          : env.SUPABASE_DOCUMENT_BUCKET;

      const randomKey = crypto.randomBytes(16).toString('hex');
      const ext = file.originalname.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'bin';
      const storagePath = `${orgId}/${input.category.toLowerCase()}/${randomKey}.${ext}`;

      if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
        const uploadRes = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${bucket}/${storagePath}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            'Content-Type': file.mimetype,
            'x-upsert': 'false',
          },
          body: new Uint8Array(file.buffer),
        });
        if (!uploadRes.ok) {
          throw new ServiceUnavailableError('Cloud document storage upload failed. Please retry.');
        }
      } else if (env.NODE_ENV === 'production') {
        throw new ServiceUnavailableError('Cloud document storage is not configured.');
      }

      const doc = await prisma.document.create({
        data: {
          organizationId: orgId,
          employeeId: targetEmployeeId ?? null,
          category: input.category,
          title: input.title.trim(),
          fileName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storageBucket: bucket,
          storagePath,
          status: DocumentStatus.UPLOADED,
          uploadedBy: req.auth!.userId,
        },
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'DOCUMENT_UPLOADED',
        resourceType: 'Document',
        resourceId: doc.id,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ document: doc });
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.get('/:id/signed-url', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const doc = await prisma.document.findFirst({
      where: { id: String(req.params.id), organizationId: orgId, status: { not: DocumentStatus.DELETED } },
    });
    if (!doc) throw new NotFoundError('Document not found');

    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    if (!isHrOrAdmin && doc.category !== DocumentCategory.POLICY && doc.employeeId !== req.auth!.employeeId) {
      throw new ForbiddenError('You do not have permission to access this document.');
    }

    await recordAudit({
      organizationId: orgId,
      actorUserId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'DOCUMENT_ACCESSED',
      resourceType: 'Document',
      resourceId: doc.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      const signRes = await fetch(
        `${env.SUPABASE_URL}/storage/v1/object/sign/${doc.storageBucket}/${doc.storagePath}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ expiresIn: 120 }),
        }
      );
      if (!signRes.ok) {
        throw new ServiceUnavailableError('Unable to generate signed download URL.');
      }
      const data = (await signRes.json()) as { signedURL: string };
      return res.json({ signedUrl: `${env.SUPABASE_URL}/storage/v1${data.signedURL}`, expiresInSeconds: 120 });
    }

    res.json({
      signedUrl: null,
      storagePath: doc.storagePath,
      notice: 'Supabase Storage credentials not configured in local environment.',
    });
  } catch (err) {
    next(err);
  }
});

documentRouter.patch(
  '/:id/verify',
  requirePermission(PERMISSIONS.DOCUMENT_MANAGE_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { status } = z.object({ status: z.enum(['VERIFIED', 'REJECTED']) }).parse(req.body);
      const doc = await prisma.document.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!doc) throw new NotFoundError('Document not found');

      const updated = await prisma.document.update({
        where: { id: doc.id },
        data: { status: status as DocumentStatus, verifiedBy: req.auth!.userId },
      });
      res.json({ document: updated });
    } catch (err) {
      next(err);
    }
  }
);
