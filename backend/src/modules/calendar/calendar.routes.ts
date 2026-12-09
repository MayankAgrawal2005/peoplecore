import { Router, Request, Response, NextFunction } from 'express';
import { ApprovalStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requireTenant } from '../../middleware/auth';

export const calendarRouter = Router();

calendarRouter.use(requireAuth, requireTenant);

calendarRouter.get('/events', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const [holidays, leaves] = await Promise.all([
      prisma.holiday.findMany({ where: { organizationId: orgId }, orderBy: { date: 'asc' } }),
      prisma.leaveRequest.findMany({
        where: {
          organizationId: orgId,
          status: ApprovalStatus.APPROVED,
          ...(req.auth!.employeeId && req.auth!.role === 'EMPLOYEE'
            ? { employeeId: req.auth!.employeeId }
            : {}),
        },
        include: {
          employee: { select: { fullName: true } },
          leaveType: { select: { name: true } },
        },
        orderBy: { startDate: 'asc' },
        take: 100,
      }),
    ]);

    const events = [
      ...holidays.map((h) => ({
        id: `hol-${h.id}`,
        title: h.name,
        type: 'HOLIDAY',
        startDate: h.date.toISOString().slice(0, 10),
        endDate: h.date.toISOString().slice(0, 10),
      })),
      ...leaves.map((l) => ({
        id: `leave-${l.id}`,
        title: `${l.employee.fullName} — ${l.leaveType.name}`,
        type: 'LEAVE',
        startDate: l.startDate.toISOString().slice(0, 10),
        endDate: l.endDate.toISOString().slice(0, 10),
      })),
    ];

    res.json({ events });
  } catch (err) {
    next(err);
  }
});

calendarRouter.get('/ics', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const holidays = await prisma.holiday.findMany({
      where: { organizationId: orgId },
      orderBy: { date: 'asc' },
    });

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//PeopleCore//HRMS Calendar//EN',
      ...holidays.flatMap((h) => {
        const dt = h.date.toISOString().slice(0, 10).replace(/-/g, '');
        return [
          'BEGIN:VEVENT',
          `UID:holiday-${h.id}@peoplecore.local`,
          `DTSTART;VALUE=DATE:${dt}`,
          `SUMMARY:${h.name}`,
          'END:VEVENT',
        ];
      }),
      'END:VCALENDAR',
    ];

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="peoplecore-calendar.ics"');
    res.send(lines.join('\r\n'));
  } catch (err) {
    next(err);
  }
});
