import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import DialogPortal from './DialogPortal';

const STORAGE_KEY = 'excursao-pdf-columns';
const RESERVED_KEY = 'excursao-pdf-reservas';

export const DEFAULT_PDF_COLUMNS = {
  number: true,
  name: true,
  document: true,
  ref: true,
  payment: false,
  groups: false,
  annotations: false,
};

const OPTIONS = [
  { key: 'number', label: 'Número' },
  { key: 'name', label: 'Nome' },
  { key: 'document', label: 'Documento' },
  { key: 'ref', label: 'Ref.' },
  { key: 'payment', label: 'Pagamento' },
  { key: 'groups', label: 'Quem viaja junto' },
  { key: 'annotations', label: 'Anotações' },
];

export function loadPdfColumns() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '');
    return OPTIONS.reduce((columns, option) => {
      columns[option.key] = typeof stored?.[option.key] === 'boolean'
        ? stored[option.key]
        : DEFAULT_PDF_COLUMNS[option.key];
      return columns;
    }, {});
  } catch {
    return { ...DEFAULT_PDF_COLUMNS };
  }
}

export function savePdfColumns(columns) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(columns));
  } catch {
    // lembrar é só um extra
  }
}

function loadIncludeReserved() {
  try {
    return localStorage.getItem(RESERVED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveIncludeReserved(value) {
  try {
    localStorage.setItem(RESERVED_KEY, value ? '1' : '0');
  } catch {
    // lembrar é só um extra
  }
}

export default function PdfColumnsDialog({ onClose, onConfirm }) {
  const [columns, setColumns] = useState(loadPdfColumns);
  const [includeReserved, setIncludeReserved] = useState(loadIncludeReserved);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const selectedCount = OPTIONS.filter((option) => columns[option.key]).length;

  const toggle = (key) => {
    setError(null);
    setColumns((current) => ({ ...current, [key]: !current[key] }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (selectedCount < 1) {
      setError('Marque pelo menos uma coluna.');
      return;
    }
    savePdfColumns(columns);
    saveIncludeReserved(includeReserved);
    setSaving(true);
    setError(null);
    try {
      await onConfirm(columns, { includeReserved });
      onClose();
    } catch (confirmError) {
      setError(confirmError.message || 'Não foi possível baixar a lista.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogPortal onClose={onClose}>
    <div className="confirm-overlay" onClick={onClose}>
      <form
        className="confirm-dialog"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <h2>Baixar lista</h2>
        <div className="pdf-people" role="radiogroup" aria-label="Quem entra na lista">
          {[
            { value: false, label: 'Só confirmados' },
            { value: true, label: 'Confirmados + Reservas' },
          ].map((option) => {
            const on = includeReserved === option.value;
            return (
              <label key={option.label} className={`pdf-columns__row${on ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="pdf-people"
                  checked={on}
                  onChange={() => setIncludeReserved(option.value)}
                />
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
        <button
          type="button"
          className="pdf-columns__toggle"
          aria-expanded={columnsOpen}
          aria-controls="pdf-columns-list"
          onClick={() => setColumnsOpen((open) => !open)}
        >
          <span>Colunas do PDF</span>
          <small>{selectedCount} de {OPTIONS.length}</small>
          <ChevronDown size={24} aria-hidden="true" />
        </button>
        <div className="pdf-columns" id="pdf-columns-list" hidden={!columnsOpen}>
          <p>Marque o que entra na lista. A escolha fica lembrada.</p>
          {OPTIONS.map((option) => {
            const on = Boolean(columns[option.key]);
            return (
              <label
                key={option.key}
                className={`pdf-columns__row${on ? ' is-on' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(option.key)}
                />
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
        {error && (
          <div className="feedback-warning">
            <strong>{error}</strong>
          </div>
        )}
        <div className="confirm-dialog__actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || selectedCount < 1}>
            {saving ? 'Baixando...' : 'Baixar lista'}
          </button>
        </div>
      </form>
    </div>
    </DialogPortal>
  );
}
