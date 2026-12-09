import { toast } from 'sonner';

const TOAST_DURATION_MS = 2000;

export function notifySuccess(message: string, id?: string) {
  toast.success(message, {
    id: id || `success-${message}`,
    duration: TOAST_DURATION_MS,
  });
}

export function notifyError(message: string, id?: string) {
  toast.error(message, {
    id: id || `error-${message}`,
    duration: TOAST_DURATION_MS,
  });
}

export function notifyInfo(message: string, id?: string) {
  toast.info(message, {
    id: id || `info-${message}`,
    duration: TOAST_DURATION_MS,
  });
}
