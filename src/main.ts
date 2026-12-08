import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { getLang, setLang } from './ui/i18n';
import { mountShell } from './ui/shell';
import { showUpdateBanner } from './ui/update-banner';

setLang(getLang());
mountShell(document.getElementById('app')!);
// Prompt-style updates: a new version waits until the user chooses to reload.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh: () => showUpdateBanner(() => void updateSW(true)),
});
