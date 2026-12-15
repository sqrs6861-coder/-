import React, {useRef, useState} from 'react';
import {AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X} from 'lucide-react';
import {
  downloadExcelTemplateRTL,
  parseExcelWorkbookFile,
  type ExcelColumnDef,
  type ExcelParseResult,
} from '../utils/excelImporter';
import {StepHelpButton} from './StepHelp';

interface ExcelImportModalProps<T> {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  templateFilename: string;
  templateSheetName: string;
  columns: ExcelColumnDef[];
  extraSampleRows?: Array<Array<string | number>>;
  parseRow: (cells: Record<string, unknown>, rowIndex: number) => {record?: T; errors: string[]};
  previewHeaders: string[];
  renderPreviewCells: (record: T) => Array<string | number>;
  onConfirmImport: (records: T[]) => Promise<void>;
}

export function ExcelImportModal<T>({
  isOpen,
  onClose,
  title,
  subtitle,
  templateFilename,
  templateSheetName,
  columns,
  extraSampleRows = [],
  parseRow,
  previewHeaders,
  renderPreviewCells,
  onConfirmImport,
}: ExcelImportModalProps<T>) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [parseResult, setParseResult] = useState<ExcelParseResult<T> | null>(null);
  const [parseError, setParseError] = useState<string>('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  if (!isOpen) return null;

  const resetState = () => {
    setSelectedFileName('');
    setParseResult(null);
    setParseError('');
    setParsing(false);
    setImporting(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    await downloadExcelTemplateRTL(templateFilename, templateSheetName, columns, extraSampleRows);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    setParseError('');
    setParseResult(null);
    setParsing(true);

    try {
      const result = await parseExcelWorkbookFile(file, columns, parseRow);
      setParseResult(result);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'تعذر قراءة ملف Excel المحدد');
    } finally {
      setParsing(false);
    }
  };

  const handleConfirm = async () => {
    if (!parseResult || parseResult.validRecords.length === 0 || importing) return;
    setImporting(true);
    try {
      await onConfirmImport(parseResult.validRecords);
      resetState();
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-300 rounded-xl max-w-4xl w-full overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#0F2744] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-blue-300 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base truncate">{title}</h3>
              <p className="text-[11px] text-slate-300 truncate">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StepHelpButton guideKey="excel_import" label="تعليمات" variant="dark" />
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded hover:bg-[#1E3A5F] text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Action Bar: Template Download & Computer File Upload */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <div className="font-display font-bold text-[#0F2744]">
                  1. تنزيل نموذج الإكسل الجاهز
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  ملف RTL مرتب بالأعمدة المعتمدة وصف مثالي لتعبئته بسهولة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDownloadTemplate()}
                className="px-3.5 py-2 rounded-md border border-[#1D4ED8] bg-white hover:bg-blue-50 text-[#0F2744] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 text-[#1D4ED8]" />
                <span>تحميل النموذج</span>
              </button>
            </div>

            <div className="border border-slate-200 rounded-lg p-3.5 bg-blue-50/50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display font-bold text-[#0F2744]">
                  2. اختيار ملف من جهاز الكمبيوتر
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 truncate font-mono-num">
                  {selectedFileName
                    ? `الملف المختار: ${selectedFileName}`
                    : 'يدعم صيغ .xlsx و .xls و .csv'}
                </p>
              </div>
              <label className="px-3.5 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4" />
                <span>{parsing ? 'جاري القراءة...' : 'اختيار ملف Excel'}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Expected Columns Reference */}
          <div className="border border-slate-200 rounded-lg p-3 bg-white space-y-1.5">
            <div className="font-display font-bold text-[#0F2744]">
              الأعمدة المدعومة في الاستيراد ({columns.length} عمود):
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {columns.map((col) => (
                <span
                  key={col.key}
                  className={`px-2 py-0.5 rounded border ${
                    col.required
                      ? 'border-blue-300 bg-blue-50 text-[#0F2744] font-bold'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  {col.label}
                  {col.required ? ' *' : ''}
                </span>
              ))}
            </div>
          </div>

          {parseError && (
            <div className="border border-red-300 bg-red-50 text-red-900 rounded-lg p-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {parseResult && (
            <div className="space-y-3">
              {/* Parse Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50">
                  <div className="text-[11px] text-slate-500">الأعمدة المتطابقة</div>
                  <div className="font-mono-num font-bold text-base text-[#0F2744] mt-0.5">
                    {parseResult.matchedColumnsCount} / {columns.length}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50">
                  <div className="text-[11px] text-slate-500">إجمالي الصفوف</div>
                  <div className="font-mono-num font-bold text-base text-[#0F2744] mt-0.5">
                    {parseResult.totalRows}
                  </div>
                </div>
                <div className="border border-blue-200 rounded-lg p-2.5 bg-blue-50">
                  <div className="text-[11px] text-slate-600">سجلات صالحة للاستيراد</div>
                  <div className="font-mono-num font-bold text-base text-[#1D4ED8] mt-0.5">
                    {parseResult.validRecords.length}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5 bg-white">
                  <div className="text-[11px] text-slate-500">صفوف مستبعدة / أخطاء</div>
                  <div
                    className={`font-mono-num font-bold text-base mt-0.5 ${
                      parseResult.invalidRows.length > 0 ? 'text-red-700' : 'text-slate-700'
                    }`}
                  >
                    {parseResult.invalidRows.length}
                  </div>
                </div>
              </div>

              {/* Validation Errors List */}
              {parseResult.invalidRows.length > 0 && (
                <div className="border border-amber-300 bg-amber-50 rounded-lg p-3 space-y-1.5">
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>صفوف تحتاج مراجعة (لن تُستورد حتى تصحيحها في ملف الإكسل):</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-amber-900 max-h-32 overflow-y-auto">
                    {parseResult.invalidRows.slice(0, 20).map((err) => (
                      <li key={err.rowIndex} className="font-mono-num">
                        • الصف #{err.rowIndex}: {err.errors.join('، ')}
                        {err.preview ? ` (${err.preview})` : ''}
                      </li>
                    ))}
                    {parseResult.invalidRows.length > 20 && (
                      <li>... وهناك {parseResult.invalidRows.length - 20} صفوف أخرى.</li>
                    )}
                  </ul>
                </div>
              )}

              {/* Preview Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between font-bold text-[#0F2744]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#1D4ED8]" />
                    <span>
                      معاينة السجلات الجاهزة للاستيراد ({parseResult.validRecords.length})
                    </span>
                  </span>
                  {parseResult.validRecords.length > 50 && (
                    <span className="text-[11px] text-slate-500">يتم عرض أول 50 سجلاً</span>
                  )}
                </div>
                <div className="overflow-x-auto max-h-60">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>م</th>
                        {previewHeaders.map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {parseResult.validRecords.length === 0 ? (
                        <tr>
                          <td colSpan={previewHeaders.length + 1} className="text-center py-6 text-slate-500">
                            لا توجد سجلات صالحة للاستيراد في هذا الملف. تأكد من أسماء الأعمدة في النموذج.
                          </td>
                        </tr>
                      ) : (
                        parseResult.validRecords.slice(0, 50).map((rec, idx) => (
                          <tr key={idx}>
                            <td className="font-mono-num">{idx + 1}</td>
                            {renderPreviewCells(rec).map((val, cIdx) => (
                              <td key={cIdx} className="font-mono-num">
                                {val}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 px-5 py-3 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-600">
            تُحفظ السجلات المستوردة مباشرة في النظام مع إمكانية التعديل أو الطباعة لاحقاً.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={importing}
              className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={!parseResult || parseResult.validRecords.length === 0 || importing}
              onClick={() => void handleConfirm()}
              className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {importing
                  ? 'جاري الاستيراد...'
                  : `اعتماد واستيراد (${parseResult?.validRecords.length || 0} سجل)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
