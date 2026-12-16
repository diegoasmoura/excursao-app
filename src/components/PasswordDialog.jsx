import { useState } from 'react';
import DialogPortal from './DialogPortal';
import { api } from '../lib/api';

export default function PasswordDialog({ onClose }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    if (next !== repeat) {
      setError('As duas senhas novas estão diferentes.');
      return;
    }
    setSaving(true);
    setError(null);
    const { error: saveError } = await api.changePassword({ current, next });
    setSaving(false);
    if (saveError) setError(saveError.message);
    else setDone(true);
  };

  const field = (id, label, value, onChange, autoComplete) => (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      <input
        id={id}
        className="form-input"
        type={show ? 'text' : 'password'}
        required
        minLength={id === 'password-current' ? undefined : 8}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );

  return (
    <DialogPortal onClose={onClose}>
    <div className="confirm-overlay" onClick={onClose}>
      <form
        className="confirm-dialog confirm-dialog--settings"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <h2>Trocar senha</h2>
        {done ? (
          <>
            <p>Senha trocada. Os outros aparelhos vão pedir a senha nova.</p>
            <div className="confirm-dialog__actions">
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Fechar
              </button>
            </div>
          </>
        ) : (
          <>
            <p>A senha nova precisa de pelo menos 8 caracteres.</p>
            {field('password-current', 'Senha atual', current, setCurrent, 'current-password')}
            {field('password-next', 'Senha nova', next, setNext, 'new-password')}
            {field('password-repeat', 'Repita a senha nova', repeat, setRepeat, 'new-password')}
            <label className="login-remember">
              <input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} />
              Mostrar as senhas
            </label>
            {error && (
              <div className="feedback-warning">
                <strong>{error}</strong>
              </div>
            )}
            <div className="confirm-dialog__actions">
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Salvando...' : 'Trocar senha'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
    </DialogPortal>
  );
}
