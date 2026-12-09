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
    const scopeSelf = req.query.scope === 'self';
    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    const where: Record<string, unknown> = {
      organizationId: orgId,
      status: { not: DocumentStatus.DELETED },
    };
    if (scopeSelf || !isHrOrAdmin) {
      where.OR = [
        { employeeId: req.auth!.employeeId ?? '__none__', employeeVisible: true },
        { category: DocumentCategory.POLICY },
      ];
    }

    const documents = await prisma.document.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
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
          description: z.string().max(500).optional(),
          expiryDate: z.string().optional(),
          employeeVisible: z.union([z.boolean(), z.string()]).optional(),
          acknowledgementRequired: z.union([z.boolean(), z.string()]).optional(),
          verificationRequired: z.union([z.boolean(), z.string()]).optional(),
          onboardingTaskId: z.string().optional(),
          policyCategory: z.string().max(80).optional(),
          policyVersion: z.string().max(30).optional(),
          effectiveDate: z.string().optional(),
          aiIndexed: z.union([z.boolean(), z.string()]).optional(),
        })
        .parse(req.body);

      const toBool = (v: boolean | string | undefined, def: boolean) =>
        v === undefined ? def : v === true || v === 'true';

      const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
      let targetEmployeeId: string | null =
        input.category === DocumentCategory.POLICY
          ? null
          : isHrOrAdmin && input.employeeId
          ? input.employeeId
          : req.auth!.employeeId ?? null;

      if (isHrOrAdmin && input.employeeId && input.category !== DocumentCategory.POLICY) {
        const emp = await prisma.employee.findFirst({
          where: { id: input.employeeId, organizationId: orgId },
          select: { id: true },
        });
        if (!emp) throw new BadRequestError('Selected employee not found in this organization.');
        targetEmployeeId = emp.id;
      }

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
          employeeId: targetEmployeeId,
          category: input.category,
          title: input.title.trim(),
          description: input.description ?? null,
          fileName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storageBucket: bucket,
          storagePath,
          status: DocumentStatus.UPLOADED,
          expiryDate: input.expiryDate ? new Date(input.expiryDate) : null,
          employeeVisible: toBool(input.employeeVisible, true),
          acknowledgementRequired: toBool(input.acknowledgementRequired, false),
          verificationRequired: toBool(input.verificationRequired, false),
          onboardingTaskId: input.onboardingTaskId || null,
          policyCategory: input.policyCategory ?? null,
          policyVersion: input.policyVersion ?? null,
          effectiveDate: input.effectiveDate ? new Date(input.effectiveDate) : null,
          aiIndexed: input.category === DocumentCategory.POLICY ? toBool(input.aiIndexed, false) : false,
          uploadedBy: req.auth!.userId,
        },
        include: {
          employee: { select: { id: true, fullName: true, employeeCode: true } },
        },
      });

      // If this is an AI-indexed company policy, chunk and store it in KnowledgeDocument/KnowledgeChunk
      if (doc.category === DocumentCategory.POLICY && doc.aiIndexed) {
        const extractedText = file.mimetype.startsWith('text/')
          ? file.buffer.toString('utf-8')
          : `${doc.title}\n${doc.description || ''}`;
        if (extractedText.trim().length >= 10) {
          try {
            const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/ai/chunk`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
              },
              body: JSON.stringify({ text: extractedText }),
            });
            let contentHash = crypto.createHash('sha256').update(extractedText).digest('hex');
            let embeddingModel = env.AI_EMBEDDING_MODEL;
            let chunks: Array<{ chunk_index: number; content: string }> = [{ chunk_index: 0, content: extractedText }];
            if (pyRes.ok) {
              const pyData = (await pyRes.json()) as {
                content_hash: string;
                embedding_model: string;
                chunks: Array<{ chunk_index: number; content: string }>;
              };
              contentHash = pyData.content_hash;
              embeddingModel = pyData.embedding_model;
              chunks = pyData.chunks;
            }
            const allowedRoles = [
              Role.COMPANY_ADMIN,
              Role.HR_OFFICER,
              Role.MANAGER,
              Role.PAYROLL_SPECIALIST,
              Role.EMPLOYEE,
            ];
            await prisma.knowledgeDocument.create({
              data: {
                organizationId: orgId,
                title: doc.title,
                category: doc.policyCategory || 'HR_POLICY',
                contentHash,
                allowedRoles,
                embeddingModel,
                embeddingVersion: '1.0',
                chunks: {
                  create: chunks.map((c) => ({
                    organizationId: orgId,
                    chunkIndex: c.chunk_index,
                    content: c.content,
                    allowedRoles,
                    embeddingModel,
                  })),
                },
              },
            });
          } catch {
            // Non-fatal: policy upload still succeeds; HR can retry indexing via POST /documents/:id/index
          }
        }
      }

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

documentRouter.post(
  '/:id/index',
  requirePermission(PERMISSIONS.DOCUMENT_MANAGE_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const doc = await prisma.document.findFirst({
        where: { id: String(req.params.id), organizationId: orgId, category: DocumentCategory.POLICY, status: { not: DocumentStatus.DELETED } },
      });
      if (!doc) throw new NotFoundError('Policy document not found');

      let extractedText = `${doc.title}\n${doc.description || ''}`;
      if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && doc.mimeType.startsWith('text/')) {
        const signRes = await fetch(`${env.SUPABASE_URL}/storage/v1/object/sign/${doc.storageBucket}/${doc.storagePath}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ expiresIn: 120 }),
        });
        if (signRes.ok) {
          const signData = (await signRes.json()) as { signedURL?: string };
          if (signData.signedURL) {
            const fileRes = await fetch(`${env.SUPABASE_URL}/storage/v1${signData.signedURL}`);
            if (fileRes.ok) {
              extractedText = await fileRes.text();
            }
          }
        }
      }

      const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/ai/chunk`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
        },
        body: JSON.stringify({ text: extractedText }),
      });
      let contentHash = crypto.createHash('sha256').update(extractedText).digest('hex');
      let embeddingModel = env.AI_EMBEDDING_MODEL;
      let chunks: Array<{ chunk_index: number; content: string }> = [{ chunk_index: 0, content: extractedText }];
      if (pyRes.ok) {
        const pyData = (await pyRes.json()) as {
          content_hash: string;
          embedding_model: string;
          chunks: Array<{ chunk_index: number; content: string }>;
        };
        contentHash = pyData.content_hash;
        embeddingModel = pyData.embedding_model;
        chunks = pyData.chunks;
      }

      const allowedRoles = [
        Role.COMPANY_ADMIN,
        Role.HR_OFFICER,
        Role.MANAGER,
        Role.PAYROLL_SPECIALIST,
        Role.EMPLOYEE,
      ];

      await prisma.knowledgeDocument.updateMany({
        where: { organizationId: orgId, title: doc.title, isDeleted: false },
        data: { isDeleted: true },
      });

      const kDoc = await prisma.knowledgeDocument.create({
        data: {
          organizationId: orgId,
          title: doc.title,
          category: doc.policyCategory || 'HR_POLICY',
          contentHash,
          allowedRoles,
          embeddingModel,
          embeddingVersion: '1.0',
          chunks: {
            create: chunks.map((c) => ({
              organizationId: orgId,
              chunkIndex: c.chunk_index,
              content: c.content,
              allowedRoles,
              embeddingModel,
            })),
          },
        },
      });
      await prisma.document.update({ where: { id: doc.id }, data: { aiIndexed: true } });
      res.json({ indexed: true, knowledgeDocumentId: kDoc.id, chunksCount: chunks.length });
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
  '/:id',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const doc = await prisma.document.findFirst({
        where: { id: String(req.params.id), organizationId: orgId, status: { not: DocumentStatus.DELETED } },
      });
      if (!doc) throw new NotFoundError('Document not found');

      const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
      if (!isHrOrAdmin) {
        if (doc.employeeId !== req.auth!.employeeId || doc.uploadedBy !== req.auth!.userId || doc.status === 'VERIFIED') {
          throw new ForbiddenError('You can only edit your own unverified uploaded documents.');
        }
      }

      const input = z
        .object({
          title: z.string().min(2).max(150).optional(),
          category: z.nativeEnum(DocumentCategory).optional(),
          employeeId: z.string().optional().nullable(),
          description: z.string().max(500).optional().nullable(),
          expiryDate: z.string().optional().nullable(),
          employeeVisible: z.boolean().optional(),
          acknowledgementRequired: z.boolean().optional(),
          verificationRequired: z.boolean().optional(),
          policyCategory: z.string().max(80).optional().nullable(),
          policyVersion: z.string().max(30).optional().nullable(),
          effectiveDate: z.string().optional().nullable(),
          aiIndexed: z.boolean().optional(),
        })
        .parse(req.body);

      if (isHrOrAdmin && input.employeeId) {
        const emp = await prisma.employee.findFirst({
          where: { id: input.employeeId, organizationId: orgId },
          select: { id: true },
        });
        if (!emp) throw new BadRequestError('Selected employee not found in this organization.');
      }

      const updated = await prisma.document.update({
        where: { id: doc.id },
        data: {
          ...(input.title ? { title: input.title.trim() } : {}),
          ...(input.category && isHrOrAdmin ? { category: input.category } : {}),
          ...(input.employeeId !== undefined && isHrOrAdmin ? { employeeId: input.employeeId || null } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.expiryDate !== undefined ? { expiryDate: input.expiryDate ? new Date(input.expiryDate) : null } : {}),
          ...(input.employeeVisible !== undefined && isHrOrAdmin ? { employeeVisible: input.employeeVisible } : {}),
          ...(input.acknowledgementRequired !== undefined && isHrOrAdmin
            ? { acknowledgementRequired: input.acknowledgementRequired }
            : {}),
          ...(input.verificationRequired !== undefined && isHrOrAdmin
            ? { verificationRequired: input.verificationRequired }
            : {}),
          ...(input.policyCategory !== undefined ? { policyCategory: input.policyCategory } : {}),
          ...(input.policyVersion !== undefined ? { policyVersion: input.policyVersion } : {}),
          ...(input.effectiveDate !== undefined
            ? { effectiveDate: input.effectiveDate ? new Date(input.effectiveDate) : null }
            : {}),
          ...(input.aiIndexed !== undefined && isHrOrAdmin ? { aiIndexed: input.aiIndexed } : {}),
        },
        include: {
          employee: { select: { id: true, fullName: true, employeeCode: true } },
        },
      });
      res.json({ document: updated });
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.post(
  '/:id/replace',
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const doc = await prisma.document.findFirst({
        where: { id: String(req.params.id), organizationId: orgId, status: { not: DocumentStatus.DELETED } },
      });
      if (!doc) throw new NotFoundError('Document not found');

      const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
      if (!isHrOrAdmin && (doc.employeeId !== req.auth!.employeeId || doc.uploadedBy !== req.auth!.userId)) {
        throw new ForbiddenError('Not authorized to replace this document.');
      }

      const file = req.file;
      if (!file) throw new BadRequestError('Replacement file is required.');
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        throw new BadRequestError('Unsupported file type.');
      }
      if (!hasValidMagicBytes(file.mimetype, file.buffer)) {
        throw new BadRequestError('File content does not match its declared MIME type.');
      }

      const randomKey = crypto.randomBytes(16).toString('hex');
      const ext = file.originalname.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'bin';
      const newStoragePath = `${orgId}/${doc.category.toLowerCase()}/${randomKey}.${ext}`;

      if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
        const uploadRes = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${doc.storageBucket}/${newStoragePath}`, {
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
          throw new ServiceUnavailableError('Cloud storage upload failed during file replacement.');
        }
      }

      const updated = await prisma.document.update({
        where: { id: doc.id },
        data: {
          fileName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storagePath: newStoragePath,
          version: doc.version + 1,
          status: DocumentStatus.UPLOADED,
          rejectionReason: null,
        },
        include: {
          employee: { select: { id: true, fullName: true, employeeCode: true } },
        },
      });
      res.json({ document: updated });
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.post('/:id/acknowledge', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const doc = await prisma.document.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId!, status: { not: DocumentStatus.DELETED } },
    });
    if (!doc) throw new NotFoundError('Document not found');
    const updated = await prisma.document.update({
      where: { id: doc.id },
      data: { acknowledgedAt: new Date() },
    });
    res.json({ document: updated });
  } catch (err) {
    next(err);
  }
});

documentRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const doc = await prisma.document.findFirst({
      where: { id: String(req.params.id), organizationId: orgId, status: { not: DocumentStatus.DELETED } },
    });
    if (!doc) throw new NotFoundError('Document not found');
    if (doc.category === DocumentCategory.PAYSLIP) {
      throw new BadRequestError('Published payslip documents cannot be deleted.');
    }

    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    if (!isHrOrAdmin) {
      if (doc.employeeId !== req.auth!.employeeId || doc.uploadedBy !== req.auth!.userId || doc.status === 'VERIFIED') {
        throw new ForbiddenError('You can only delete your own pending uploaded documents.');
      }
    }

    await prisma.document.update({
      where: { id: doc.id },
      data: { status: DocumentStatus.DELETED },
    });
    await recordAudit({
      organizationId: orgId,
      actorUserId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'DOCUMENT_DELETED',
      resourceType: 'Document',
      resourceId: doc.id,
      afterState: { title: doc.title, fileName: doc.fileName },
    });
    res.json({ message: 'Document deleted.' });
  } catch (err) {
    next(err);
  }
});

documentRouter.patch(
  '/:id/verify',
  requirePermission(PERMISSIONS.DOCUMENT_MANAGE_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { status, rejectionReason } = z
        .object({
          status: z.enum(['VERIFIED', 'REJECTED']),
          rejectionReason: z.string().max(400).optional(),
        })
        .parse(req.body);
      if (status === 'REJECTED' && !rejectionReason?.trim()) {
        throw new BadRequestError('Rejection reason is required.');
      }
      const doc = await prisma.document.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!doc) throw new NotFoundError('Document not found');

      const updated = await prisma.document.update({
        where: { id: doc.id },
        data: {
          status: status as DocumentStatus,
          verifiedBy: req.auth!.userId,
          rejectionReason: status === 'REJECTED' ? rejectionReason!.trim() : null,
        },
        include: {
          employee: { select: { id: true, fullName: true, employeeCode: true } },
        },
      });
      res.json({ document: updated });
    } catch (err) {
      next(err);
    }
  }
);
