import { getLang, onLangChange, setLang, t } from './i18n';
import type { MessageKey } from './i18n';
import { mountReceiveTab } from './receive-tab';
import type { ReceiveTabHandle } from './receive-tab';
import { mountDecodeTab } from './decode-tab';
import type { DecodeTabHandle } from './decode-tab';
import { createSendTab } from './send-tab';

type TabId = 'send' | 'receive' | 'decode';
const TABS: { id: TabId; label: MessageKey }[] = [
  { id: 'send', label: 'tab.send' },
  { id: 'receive', label: 'tab.receive' },
  { id: 'decode', label: 'tab.decode' },
];

export function mountShell(root: HTMLElement): void {
  let active: TabId = 'send';

  const header = document.createElement('header');
  header.className = 'app-header';
  const brand = document.createElement('div');
  const title = document.createElement('h1');
  const tagline = document.createElement('p');
  tagline.className = 'tagline';
  brand.append(title, tagline);
  const langGroup = document.createElement('div');
  langGroup.className = 'lang-switch';
  langGroup.setAttribute('role', 'group');
  const langBtns = (['tr', 'en'] as const).map((l) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = l.toUpperCase();
    b.addEventListener('click', () => setLang(l, true));
    langGroup.append(b);
    return { l, b };
  });
  header.append(brand, langGroup);

  const tablist = document.createElement('div');
  tablist.className = 'tabs';
  tablist.setAttribute('role', 'tablist');
  const tabBtns = TABS.map(({ id }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = `tab-${id}`;
    b.className = 'tab';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', `panel-${id}`);
    b.addEventListener('click', () => select(id));
    tablist.append(b);
    return b;
  });

  const main = document.createElement('main');
  const panels = new Map<TabId, HTMLElement>();
  let receive: ReceiveTabHandle | null = null;
  let decode: DecodeTabHandle | null = null;
  for (const { id } of TABS) {
    const p = document.createElement('section');
    p.id = `panel-${id}`;
    p.className = 'panel';
    p.setAttribute('role', 'tabpanel');
    p.setAttribute('aria-labelledby', `tab-${id}`);
    if (id === 'send') p.append(createSendTab());
    else if (id === 'receive') receive = mountReceiveTab(p);
    else decode = mountDecodeTab(p);
    panels.set(id, p);
    main.append(p);
  }

  function select(id: TabId): void {
    active = id;
    TABS.forEach((tab, i) => {
      const on = tab.id === active;
      tabBtns[i].setAttribute('aria-selected', String(on));
      tabBtns[i].tabIndex = on ? 0 : -1;
      panels.get(tab.id)!.hidden = !on;
    });
    receive?.setActive(active === 'receive');
    decode?.setActive(active === 'decode');
  }

  function renderLabels(): void {
    document.title = t('app.title');
    title.textContent = t('app.title');
    tagline.textContent = t('app.tagline');
    langGroup.setAttribute('aria-label', t('lang.switch'));
    tablist.setAttribute('aria-label', t('tab.list'));
    TABS.forEach((tab, i) => (tabBtns[i].textContent = t(tab.label)));
    langBtns.forEach(({ l, b }) => b.setAttribute('aria-pressed', String(l === getLang())));
  }

  tablist.addEventListener('keydown', (e) => {
    const i = TABS.findIndex((x) => x.id === active);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
    if (next === null) return;
    const n = (next + TABS.length) % TABS.length;
    select(TABS[n].id);
    tabBtns[n].focus();
  });

  onLangChange(renderLabels);
  root.append(header, tablist, main);
  renderLabels();
  select(active);
}
