import { isBusy, onActivityChange } from './activity';
import { onLangChange, t } from './i18n';

/**
 * Shows a small, non-blocking "new version" banner. The page only reloads when
 * the user presses Reload, and the banner stays hidden while sending or receiving.
 */
export function showUpdateBanner(reload: () => void): void {
  if (document.querySelector('.update-banner')) return;
  const bar = document.createElement('div');
  bar.className = 'update-banner';
  bar.setAttribute('role', 'status');
  const msg = document.createElement('span');
  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.className = 'primary';
  const laterBtn = document.createElement('button');
  laterBtn.type = 'button';
  laterBtn.className = 'ghost';
  bar.append(msg, reloadBtn, laterBtn);

  const render = (): void => {
    msg.textContent = t('update.available');
    reloadBtn.textContent = t('update.reload');
    laterBtn.textContent = t('update.later');
    bar.hidden = isBusy();
  };
  const offLang = onLangChange(render);
  const offActivity = onActivityChange(render);
  const close = (): void => {
    offLang();
    offActivity();
    bar.remove();
  };

  reloadBtn.addEventListener('click', () => {
    if (isBusy()) return;
    close();
    reload();
  });
  laterBtn.addEventListener('click', close);

  render();
  document.body.append(bar);
}
