import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { AgentExecutionStatus, ApprovalStatus, HumanApprovalStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, TooManyRequestsError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';
import { calculateLeaveDays } from '../leave/leave.routes';

export const aiRouter = Router();

aiRouter.use(requireAuth, requireTenant);

aiRouter.get('/knowledge', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const docs = await prisma.knowledgeDocument.findMany({
      where: {
        organizationId: req.auth!.orgId!,
        isDeleted: false,
        allowedRoles: { has: req.auth!.role },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ documents: docs });
  } catch (err) {
    next(err);
  }
});

aiRouter.post(
  '/knowledge',
  requirePermission(PERMISSIONS.AI_KNOWLEDGE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          title: z.string().min(2).max(150),
          category: z.string().min(2).max(60).default('HR_POLICY'),
          content: z.string().min(20).max(20000),
          allowedRoles: z.array(z.nativeEnum(Role)).min(1).default([
            Role.COMPANY_ADMIN,
            Role.HR_OFFICER,
            Role.MANAGER,
            Role.PAYROLL_SPECIALIST,
            Role.EMPLOYEE,
          ]),
        })
        .parse(req.body);

      const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/ai/chunk`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
        },
        body: JSON.stringify({ text: input.content }),
      });

      let contentHash = crypto.createHash('sha256').update(input.content).digest('hex');
      let embeddingModel = env.AI_EMBEDDING_MODEL;
      let chunks: Array<{ chunk_index: number; content: string }> = [{ chunk_index: 0, content: input.content }];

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

      const doc = await prisma.knowledgeDocument.create({
        data: {
          organizationId: orgId,
          title: input.title.trim(),
          category: input.category.trim(),
          contentHash,
          allowedRoles: input.allowedRoles,
          embeddingModel,
          embeddingVersion: '1.0',
          chunks: {
            create: chunks.map((c) => ({
              organizationId: orgId,
              chunkIndex: c.chunk_index,
              content: c.content,
              allowedRoles: input.allowedRoles,
              embeddingModel,
            })),
          },
        },
        include: { _count: { select: { chunks: true } } },
      });

      res.status(201).json({ document: doc });
    } catch (err) {
      next(err);
    }
  }
);

aiRouter.delete(
  '/knowledge/:id',
  requirePermission(PERMISSIONS.AI_KNOWLEDGE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const doc = await prisma.knowledgeDocument.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!doc) throw new NotFoundError('Knowledge document not found');
      await prisma.knowledgeDocument.update({
        where: { id: doc.id },
        data: { isDeleted: true },
      });
      res.json({ message: 'Knowledge document removed from retrieval index.' });
    } catch (err) {
      next(err);
    }
  }
);

aiRouter.get('/conversations', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const conversations = await prisma.aIConversation.findMany({
      where: { organizationId: req.auth!.orgId!, userId: req.auth!.userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/chat', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!env.AI_ENABLED) {
      throw new BadRequestError('AI Assistant is currently disabled by configuration.');
    }

    const orgId = req.auth!.orgId!;
    const input = z
      .object({
        conversationId: z.string().optional(),
        message: z.string().min(1).max(2000),
      })
      .parse(req.body);

    // Check daily token budget for organization
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    const usage = await prisma.aIRequestLog.aggregate({
      where: { organizationId: orgId, createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true },
    });
    const usedToday = (usage._sum.inputTokens ?? 0) + (usage._sum.outputTokens ?? 0);
    if (usedToday >= env.AI_DAILY_TOKEN_BUDGET) {
      throw new TooManyRequestsError('Organization daily AI token budget exceeded.');
    }

    // Retrieve ONLY authorized, non-deleted chunks for this tenant & role
    const authorizedChunks = await prisma.knowledgeChunk.findMany({
      where: {
        organizationId: orgId,
        allowedRoles: { has: req.auth!.role },
        knowledgeDocument: { isDeleted: false },
      },
      include: { knowledgeDocument: { select: { title: true } } },
      take: 40,
    });

    // Fetch personal employee context (strictly scoped to authenticated employee)
    let userContext: Record<string, unknown> = { role: req.auth!.role };
    if (req.auth!.employeeId) {
      const year = new Date().getUTCFullYear();
      const [balances, shiftAssignment, pendingOnboarding] = await Promise.all([
        prisma.leaveBalance.findMany({
          where: { organizationId: orgId, employeeId: req.auth!.employeeId, year },
          include: { leaveType: { select: { name: true, code: true } } },
        }),
        prisma.shiftAssignment.findFirst({
          where: { organizationId: orgId, employeeId: req.auth!.employeeId, effectiveTo: null },
          include: { shift: true },
          orderBy: { effectiveFrom: 'desc' },
        }),
        prisma.onboardingTask.count({
          where: { organizationId: orgId, employeeId: req.auth!.employeeId, status: { in: ['PENDING', 'IN_PROGRESS', 'REJECTED'] } },
        }),
      ]);
      userContext = {
        role: req.auth!.role,
        leave_balances: balances.map((b) => ({
          name: b.leaveType.name,
          code: b.leaveType.code,
          available: Number(b.available),
          used: Number(b.used),
          reserved: Number(b.reserved),
        })),
        assigned_shift: shiftAssignment?.shift
          ? {
              name: shiftAssignment.shift.name,
              code: shiftAssignment.shift.code,
              start_minutes: shiftAssignment.shift.startTimeMinutes,
              end_minutes: shiftAssignment.shift.endTimeMinutes,
              grace_minutes: shiftAssignment.shift.graceMinutes,
            }
          : null,
        pending_onboarding_tasks: pendingOnboarding,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);

    let aiResponse = {
      answer: '[AI Fallback] The AI service is temporarily unavailable. You can still use all HRMS workflows normally.',
      provider: 'fallback',
      model: env.AI_MODEL,
      prompt_version: 'hr-assistant-v1.0.0',
      is_mock_mode: true,
      was_fallback: true,
      input_tokens: 0,
      output_tokens: 0,
      latency_ms: 0,
      refused: false,
      citations: [] as Array<{ title: string; score: number }>,
    };

    try {
      const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/ai/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
        },
        body: JSON.stringify({
          query: input.message,
          role: req.auth!.role,
          user_context: userContext,
          chunks: authorizedChunks.map((c) => ({
            title: c.knowledgeDocument.title,
            content: c.content,
          })),
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (pyRes.ok) {
        aiResponse = (await pyRes.json()) as typeof aiResponse;
      }
    } catch {
      clearTimeout(timer);
    }

    const conversation = input.conversationId
      ? await prisma.aIConversation.findFirst({
          where: { id: input.conversationId, organizationId: orgId, userId: req.auth!.userId },
        })
      : await prisma.aIConversation.create({
          data: {
            organizationId: orgId,
            userId: req.auth!.userId,
            title: input.message.slice(0, 60),
          },
        });

    if (!conversation) throw new NotFoundError('Conversation not found');

    const [, assistantMsg] = await prisma.$transaction([
      prisma.aIMessage.create({
        data: {
          conversationId: conversation.id,
          role: 'user',
          content: input.message,
          isMockMode: aiResponse.is_mock_mode,
        },
      }),
      prisma.aIMessage.create({
        data: {
          conversationId: conversation.id,
          role: 'assistant',
          content: aiResponse.answer,
          citations: aiResponse.citations,
          isMockMode: aiResponse.is_mock_mode,
        },
      }),
      prisma.aIRequestLog.create({
        data: {
          organizationId: orgId,
          userId: req.auth!.userId,
          provider: aiResponse.provider,
          model: aiResponse.model,
          promptVersion: aiResponse.prompt_version,
          inputTokens: aiResponse.input_tokens,
          outputTokens: aiResponse.output_tokens,
          latencyMs: aiResponse.latency_ms,
          wasFallback: aiResponse.was_fallback,
          status: aiResponse.refused ? 'REFUSED' : 'SUCCESS',
        },
      }),
    ]);

    res.json({
      conversationId: conversation.id,
      message: assistantMsg,
      isMockMode: aiResponse.is_mock_mode,
      citations: aiResponse.citations,
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/messages/:id/feedback', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = z
      .object({
        feedback: z.enum(['HELPFUL', 'NOT_HELPFUL']),
        correctionNote: z.string().max(500).optional(),
      })
      .parse(req.body);

    const updated = await prisma.aIMessage.update({
      where: { id: String(req.params.id) },
      data: { feedback: input.feedback, correctionNote: input.correctionNote ?? null },
    });
    res.json({ message: updated });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/agent/leave/propose', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required.');

    const { message } = z.object({ message: z.string().min(3).max(500) }).parse(req.body);
    const year = new Date().getUTCFullYear();

    const [balances, holidays] = await Promise.all([
      prisma.leaveBalance.findMany({
        where: { organizationId: orgId, employeeId, year },
        include: { leaveType: true },
      }),
      prisma.holiday.findMany({ where: { organizationId: orgId } }),
    ]);

    const availableBalances: Record<string, number> = {};
    for (const b of balances) {
      availableBalances[b.leaveType.code] = Number(b.available);
    }

    const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/ai/agent/leave/propose`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
      },
      body: JSON.stringify({
        message,
        available_balances: availableBalances,
        holiday_dates: holidays.map((h) => h.date.toISOString().slice(0, 10)),
      }),
    });

    if (!pyRes.ok) {
      throw new BadRequestError('Leave assistant could not process your request.');
    }

    const agentData = (await pyRes.json()) as {
      state: string;
      checkpoints: Array<{ step: number; state: string }>;
      tool_calls: Array<{ tool: string; args: object; result: object }>;
      proposed_action: {
        leave_code: string;
        start_date: string;
        end_date: string;
        is_half_day: boolean;
        days_count: number;
        reason: string;
      } | null;
      requires_confirmation: boolean;
      message: string;
    };

    const execution = await prisma.agentExecution.create({
      data: {
        organizationId: orgId,
        userId: req.auth!.userId,
        agentName: 'LeaveAssistanceAgent',
        status:
          agentData.state === 'WAITING_CONFIRMATION'
            ? AgentExecutionStatus.WAITING_CONFIRMATION
            : AgentExecutionStatus.FAILED,
        currentState: agentData.state,
        iterations: agentData.checkpoints.length,
        checkpoints: {
          create: agentData.checkpoints.map((cp) => ({
            stepNumber: cp.step,
            stateName: cp.state,
            statePayload: cp,
          })),
        },
        tools: {
          create: agentData.tool_calls.map((tc) => ({
            toolName: tc.tool,
            argsJson: tc.args,
            resultJson: tc.result,
            status: 'SUCCESS',
          })),
        },
      },
    });

    let approval = null;
    if (agentData.requires_confirmation && agentData.proposed_action) {
      approval = await prisma.humanApproval.create({
        data: {
          organizationId: orgId,
          agentExecutionId: execution.id,
          userId: req.auth!.userId,
          actionType: 'SUBMIT_LEAVE_REQUEST',
          proposedPayload: agentData.proposed_action,
          idempotencyKey: `agent-leave-${execution.id}-${crypto.randomBytes(6).toString('hex')}`,
          status: HumanApprovalStatus.PENDING,
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });
    }

    res.json({
      executionId: execution.id,
      approvalId: approval?.id ?? null,
      idempotencyKey: approval?.idempotencyKey ?? null,
      ...agentData,
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/agent/leave/confirm', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required.');

    const { approvalId, confirm } = z
      .object({ approvalId: z.string().min(1), confirm: z.boolean() })
      .parse(req.body);

    const approval = await prisma.humanApproval.findFirst({
      where: { id: approvalId, organizationId: orgId, userId: req.auth!.userId },
    });
    if (!approval) throw new NotFoundError('Approval request not found');
    if (approval.status !== HumanApprovalStatus.PENDING) {
      throw new ConflictError('This proposal has already been processed.');
    }
    if (approval.expiresAt < new Date()) {
      await prisma.humanApproval.update({
        where: { id: approval.id },
        data: { status: HumanApprovalStatus.EXPIRED },
      });
      throw new BadRequestError('This leave proposal has expired. Please create a new request.');
    }

    if (!confirm) {
      await prisma.$transaction([
        prisma.humanApproval.update({
          where: { id: approval.id },
          data: { status: HumanApprovalStatus.REJECTED, confirmedAt: new Date() },
        }),
        prisma.agentExecution.update({
          where: { id: approval.agentExecutionId },
          data: { status: AgentExecutionStatus.CANCELLED, currentState: 'CANCELLED_BY_USER' },
        }),
      ]);
      return res.json({ status: 'CANCELLED', message: 'Leave proposal cancelled.' });
    }

    const payload = approval.proposedPayload as {
      leave_code: string;
      start_date: string;
      end_date: string;
      is_half_day: boolean;
      reason: string;
    };

    const leaveType = await prisma.leaveType.findUnique({
      where: { organizationId_code: { organizationId: orgId, code: payload.leave_code } },
    });
    if (!leaveType) throw new NotFoundError('Configured leave type not found.');

    const startDate = new Date(`${payload.start_date}T00:00:00.000Z`);
    const endDate = new Date(`${payload.end_date}T00:00:00.000Z`);
    const daysCount = await calculateLeaveDays(orgId, startDate, endDate, payload.is_half_day, true, true);

    const leaveRequest = await prisma.$transaction(async (tx) => {
      const claimed = await tx.humanApproval.updateMany({
        where: { id: approval.id, status: HumanApprovalStatus.PENDING },
        data: { status: HumanApprovalStatus.EXECUTED, confirmedAt: new Date() },
      });
      if (claimed.count === 0) throw new ConflictError('Approval already executed.');

      const overlap = await tx.leaveRequest.findFirst({
        where: {
          organizationId: orgId,
          employeeId,
          status: { in: [ApprovalStatus.PENDING, ApprovalStatus.APPROVED] },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      });
      if (overlap) throw new ConflictError('This leave request overlaps an existing request.');

      if (leaveType.isPaid) {
        const balance = await tx.leaveBalance.findUnique({
          where: {
            organizationId_employeeId_leaveTypeId_year: {
              organizationId: orgId,
              employeeId,
              leaveTypeId: leaveType.id,
              year: startDate.getUTCFullYear(),
            },
          },
        });
        if (!balance || Number(balance.available) < daysCount) {
          throw new BadRequestError('Your leave balance is insufficient for the selected dates.');
        }
        await tx.leaveBalance.update({
          where: { id: balance.id },
          data: { reserved: { increment: daysCount }, available: { decrement: daysCount } },
        });
        await tx.leaveBalanceTransaction.create({
          data: {
            organizationId: orgId,
            leaveBalanceId: balance.id,
            employeeId,
            delta: -daysCount,
            txnType: 'AGENT_RESERVE_ON_SUBMIT',
            reason: `Agent leave proposal ${payload.start_date} to ${payload.end_date}`,
            createdBy: req.auth!.userId,
          },
        });
      }

      const lr = await tx.leaveRequest.create({
        data: {
          organizationId: orgId,
          employeeId,
          leaveTypeId: leaveType.id,
          startDate,
          endDate,
          isHalfDay: payload.is_half_day,
          daysCount,
          reason: payload.reason,
          status: ApprovalStatus.PENDING,
          currentStage: 'MANAGER',
          idempotencyKey: approval.idempotencyKey,
        },
      });

      await tx.agentExecution.update({
        where: { id: approval.agentExecutionId },
        data: { status: AgentExecutionStatus.COMPLETED, currentState: 'CONFIRMED_AND_SUBMITTED' },
      });

      return lr;
    });

    await recordAudit({
      organizationId: orgId,
      actorUserId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'AGENT_LEAVE_SUBMITTED',
      resourceType: 'LeaveRequest',
      resourceId: leaveRequest.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.status(201).json({ status: 'SUBMITTED', leaveRequest });
  } catch (err) {
    next(err);
  }
});

aiRouter.get('/mcp/tools', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/ai/mcp/tools`, {
      headers: { 'x-internal-token': env.INTERNAL_SERVICE_TOKEN },
    });
    if (!pyRes.ok) {
      return res.json({ protocol: 'mcp-compatible-v1', tools: [] });
    }
    res.json(await pyRes.json());
  } catch (err) {
    next(err);
  }
});
