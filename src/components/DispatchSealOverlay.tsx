import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  History,
  Mic,
  Share2,
} from 'lucide-react';
import { downloadOfficialReceiptPdf } from '../services/pdfReceipt';
import type { AppLanguage, GrievanceRecord } from '../types';

interface DispatchSealOverlayProps {
  grievance: GrievanceRecord;
  language: AppLanguage;
  onViewHistory: () => void;
  onFileAnother: () => void;
}

export function DispatchSealOverlay({
  grievance,
  language,
  onViewHistory,
  onFileAnother,
}: DispatchSealOverlayProps) {
  const isHi = language === 'hi';
  const [sealed, setSealed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSealed(true), 1250);
    return () => window.clearTimeout(timer);
  }, []);

  const shareSummaryText = `Voice2Ward Official Civic Grievance Receipt\nTracking ID: ${grievance.trackingId}\nDepartment: ${grievance.department}\nLocation: ${grievance.location}\nStatus: ${grievance.status}\nAssigned Officer: ${grievance.dispatchLog.assignedOfficer}\n7-Day Escalation Date: ${new Date(grievance.escalationDate).toLocaleDateString('en-IN')}`;

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareSummaryText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  if (!sealed) {
    return (
      <div className="v2w-perspective flex min-h-[380px] flex-col items-center justify-center py-8 text-center">
        <motion.div
          initial={{ rotateX: 0, scale: 1, y: 0 }}
          animate={{ rotateX: [0, 26, -12, 0], scale: [1, 0.92, 1.04, 0.96], y: [0, 8, -14, -22] }}
          transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex h-44 w-64 flex-col items-center justify-center rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-5 shadow-xl"
        >
          <FileCheck2 className="h-10 w-10 text-[var(--v2w-accent)]" />
          <p className="font-display mt-2 text-base font-bold text-[var(--v2w-text)]">
            {isHi ? 'आधिकारिक मुहर लग रही है...' : 'Sealing Official Civic Dispatch...'}
          </p>
          <p className="mt-1 text-xs text-[var(--v2w-muted)]">{grievance.department}</p>

          <motion.div
            initial={{ scale: 2.2, opacity: 0, rotate: -18 }}
            animate={{ scale: 1, opacity: 1, rotate: -8 }}
            transition={{ delay: 0.45, duration: 0.35, ease: 'easeOut' }}
            className="absolute -right-3 -top-3 rounded-full border-2 border-[var(--v2w-accent)] bg-[var(--v2w-card)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--v2w-accent)] shadow-md"
          >
            DISPATCHED
          </motion.div>
        </motion.div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, rotateX: 8 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      data-testid="tracking-receipt-card"
      className="space-y-4"
    >
      <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-5 shadow-md">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--v2w-success)]">
              <CheckCircle2 className="h-4 w-4" />
              {isHi ? 'सरकारी सर्वर पर दर्ज' : 'Dispatched to Authority Server'}
            </div>
            <h2 className="font-display mt-1 text-2xl font-bold text-[var(--v2w-text)]">
              {grievance.trackingId}
            </h2>
            <p className="font-mono-data text-xs text-[var(--v2w-muted)]">
              Ref: {grievance.dispatchLog.authorityRefCode} · HTTP {grievance.dispatchLog.httpStatus}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2 border-t border-[var(--v2w-border)] pt-3.5 text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--v2w-muted)]">{isHi ? 'विभाग' : 'Department'}</span>
            <span className="text-right font-semibold text-[var(--v2w-text)]">
              {grievance.department}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--v2w-muted)]">{isHi ? 'नियुक्त अधिकारी' : 'Ward Officer'}</span>
            <span className="text-right font-medium text-[var(--v2w-text)]">
              {grievance.dispatchLog.assignedOfficer}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--v2w-muted)]">{isHi ? 'स्थान' : 'Location'}</span>
            <span className="text-right font-medium text-[var(--v2w-text)]">
              {grievance.location}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--v2w-surface)] px-3 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-[var(--v2w-text)]">
              <CalendarClock className="h-4 w-4 text-[var(--v2w-highlight)]" />
              {isHi ? '7-दिवसीय स्वचालित एस्केलेशन' : '7-Day Auto-Escalation Scheduled'}
            </span>
            <span className="font-mono-data font-semibold text-[var(--v2w-text)]">
              {new Date(grievance.escalationDate).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          </div>
        </div>

        {/* Receipt Actions */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => downloadOfficialReceiptPdf(grievance)}
            data-testid="download-pdf-button"
            className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[var(--v2w-accent)] px-3 text-sm font-semibold text-white hover:bg-[var(--v2w-accent-hover)] active:scale-[0.98]"
          >
            <Download className="h-4 w-4" />
            {isHi ? 'PDF रसीद' : 'Download PDF'}
          </button>

          <button
            type="button"
            onClick={handleCopyShare}
            className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-sm font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[var(--v2w-success)]" />
                {isHi ? 'कॉपी हो गया' : 'Copied'}
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4" />
                <Copy className="h-3.5 w-3.5 hidden" />
                {isHi ? 'WhatsApp / कॉपी' : 'Copy / Share'}
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onViewHistory}
          className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[var(--v2w-text)] px-4 text-sm font-semibold text-[var(--v2w-bg)] hover:opacity-90"
        >
          <History className="h-4 w-4" />
          {isHi ? 'इतिहास में ट्रैक करें' : 'Track in History'}
        </button>

        <button
          type="button"
          onClick={onFileAnother}
          className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-4 text-sm font-semibold text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)]"
        >
          <Mic className="h-4 w-4 text-[var(--v2w-accent)]" />
          {isHi ? 'नई शिकायत दर्ज करें' : 'New Complaint'}
        </button>
      </div>
    </motion.div>
  );
}
