import { t } from './i18n';

/** Modal password prompt. Resolves with the password, or null when cancelled. */
let seq = 0;

export function askPassword(errorMsg?: string): Promise<string | null> {
  return new Promise((resolve) => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dlg = document.createElement('dialog');
    dlg.className = 'pw-dialog';
    const form = document.createElement('form');
    form.method = 'dialog';
    const title = document.createElement('h2');
    title.id = `receive-pw-title-${seq}`;
    dlg.setAttribute('aria-labelledby', title.id);
    title.textContent = t('receive.passwordTitle');
    const label = document.createElement('label');
    label.textContent = t('receive.passwordLabel');
    const input = document.createElement('input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.id = `receive-pw-${++seq}`;
    label.htmlFor = input.id;
    const err = document.createElement('p');
    err.className = 'msg error';
    err.setAttribute('role', 'alert');
    err.textContent = errorMsg ?? '';
    const row = document.createElement('div');
    row.className = 'actions';
    const ok = document.createElement('button');
    ok.type = 'submit';
    ok.className = 'primary';
    ok.textContent = t('receive.passwordOk');
    ok.disabled = true;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = t('receive.cancel');
    row.append(ok, cancel);
    form.append(title, label, input, err, row);
    dlg.append(form);

    let result: string | null = null;
    input.addEventListener('input', () => {
      ok.disabled = input.value === '';
      err.textContent = '';
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value === '') return;
      result = input.value;
      dlg.close();
    });
    cancel.addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => {
      dlg.remove();
      previouslyFocused?.focus?.();
      resolve(result);
    });
    document.body.append(dlg);
    dlg.showModal();
    input.focus();
  });
}
