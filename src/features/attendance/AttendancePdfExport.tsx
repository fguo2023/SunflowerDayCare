import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import type { MonthlyAttendanceReport } from './attendanceReport';

function PdfDownload({ file, label }: { file: File; label: string }) {
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const element = link.current;
    if (!element) return;
    const url = URL.createObjectURL(file);
    element.href = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <a
      ref={link}
      download={file.name}
      className="secondary-button settings-link"
    >
      {label}
    </a>
  );
}

export function AttendancePdfExport({
  report,
}: {
  report: MonthlyAttendanceReport;
}) {
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [download, setDownload] = useState<{ reportKey: string; file: File }>();
  const reportKey = JSON.stringify([locale, report]);

  async function generate() {
    setBusy(true);
    setFailed(false);
    setDownload(undefined);
    try {
      const { buildAttendancePdf } = await import('./attendancePdf');
      const pdf = await buildAttendancePdf(report, locale);
      const file = new File([pdf], `sunflower-attendance-${report.month}.pdf`, {
        type: pdf.type,
      });
      setDownload({ reportKey, file });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="board-links attendance-export-actions">
      <button
        className="primary-button"
        type="button"
        disabled={busy}
        onClick={() => void generate()}
      >
        {busy
          ? t('Generating PDF…', '正在生成 PDF…')
          : t('Export PDF', '导出 PDF')}
      </button>
      {download?.reportKey === reportKey && (
        <PdfDownload
          file={download.file}
          label={t('Download PDF', '下载 PDF')}
        />
      )}
      {failed && (
        <p className="pickup-status" role="alert">
          {t(
            'Could not generate the PDF. Try again.',
            '无法生成 PDF，请重试。',
          )}
        </p>
      )}
    </div>
  );
}
