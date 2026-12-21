/**
 * First run: one decision per screen.
 * 1. Who is this device for? Tapping a tile picks the whole interface and moves on.
 * 2. Connect the home: start new, join with a code, or look around in the demo.
 * 3. A name, and for the bedside: which switch, tested live.
 * 4. Invite caregivers: the code as a QR that also works with the free ntfy app.
 */
import { useState, type ReactNode } from 'react';
import { useApp } from '../app-context';
import { formatTopic, newHouseholdTopic, parseHouseholdCode } from '../core/ids';
import { DEFAULT_SERVER } from '../core/store';
import type { InputMode, Role } from '../core/types';
import { demoSettings } from '../demo';
import { LANGUAGES, setLanguage, t, type Language } from '../i18n';
import { askNotificationPermission, cannotSend } from '../platform/device';
import { chime, unlockAudio } from '../platform/sound';
import { Icon, Logo, type IconName } from '../ui/icons';
import { IconButton, Pills } from '../ui/kit';
import { Qr } from '../ui/Qr';
import { Lens, useScene } from '../ui/SceneView';
import { scene } from '../ui/scene';

const ROLES: { role: Role; icon: IconName; wide?: boolean }[] = [
  { role: 'call', icon: 'bell', wide: true },
  { role: 'sound', icon: 'ear' },
  { role: 'caregiver', icon: 'heart' },
  { role: 'night', icon: 'moon' },
  { role: 'relay', icon: 'radio' },
];
const MODES: InputMode[] = ['direct', 'scan', 'step', 'dwell', 'touch'];

export function Setup() {
  const { settings, update } = useApp();
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<Role>(settings.role);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [home, setHome] = useState<{ server: string; topic: string; isNew: boolean } | null>(null);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<InputMode>(settings.input.mode);
  const [testedKey, setTestedKey] = useState<string | null>(null);

  useScene(step === 0 ? { glow: 0.95, spin: 0.14 } : { glow: 0.55, spin: 0.08, x: 0.95, y: 0.02, radius: 200 });

  const setLang = (l: Language) => {
    setLanguage(l);
    update({ language: l });
  };
  const next = (n: number) => {
    setStep(n);
    window.scrollTo(0, 0);
  };
  const join = () => {
    const parsed = parseHouseholdCode(code, DEFAULT_SERVER);
    if (!parsed) return setCodeError(true);
    setHome({ ...parsed, isNew: false });
    next(2);
  };
  const tryDemo = () => update((s) => ({ ...demoSettings(role, s), deviceId: s.deviceId, language: s.language }));

  const finish = async () => {
    await unlockAudio();
    if (role === 'caregiver') void askNotificationPermission();
    update((s) => ({
      ...s,
      role,
      setupDone: true,
      server: home?.server ?? s.server,
      topic: home?.topic ?? s.topic,
      deviceName: name.trim() || t(`role.${role}.short`),
      input: { ...s.input, mode },
    }));
  };
  const steps = home && !home.isNew ? 3 : 4;

  if (step === 0)
    return (
      <main className="shell" aria-label={t('appName')}>
        <header className="topbar">
          <div className="brand">
            <Logo size={38} />
            <span className="brand-name">{t('appName')}</span>
          </div>
          <Pills label={t('setup.language')} value={settings.language} onChange={setLang} options={LANGUAGES.map((l) => ({ value: l.code, label: l.name }))} />
        </header>
        <section className="hero">
          <Lens className="hero-lens" />
          <h1 className="display">{t('setup.welcome')}</h1>
          <p className="body muted" style={{ maxWidth: '26em' }}>
            {t('setup.welcomeSub')}
          </p>
        </section>
        <h2 className="eyebrow">{t('setup.who')}</h2>
        <section className="bento">
          {ROLES.map((r) => (
            <button
              key={r.role}
              className={`tile ${r.wide ? 'wide-tile' : ''}`}
              onClick={() => {
                scene.kick(0.6);
                setRole(r.role);
                next(1);
              }}
            >
              <span className={`disc ${r.wide ? 'fire' : ''}`}>
                <Icon name={r.icon} />
              </span>
              <span className="stack" style={{ gap: 5 }}>
                <span>{t(`role.${r.role}`)}</span>
                <span className="label">{t(`role.${r.role}.who`)}</span>
              </span>
            </button>
          ))}
        </section>
      </main>
    );

  return (
    <main className="shell narrow" key={step} aria-label={t('appName')}>
      <header className="topbar">
        <IconButton icon="back" label={t('common.back')} onClick={() => next(step - 1)} />
        <span className="subtitle">{t(`role.${role}`)}</span>
        <span style={{ width: 56 }} />
      </header>
      <div className="progress" role="img" aria-label={`${step + 1} / ${steps}`}>
        {Array.from({ length: steps }, (_, i) => (
          <i key={i} className={i <= step ? 'on' : ''} />
        ))}
      </div>

      {step === 1 && (
        <>
          <Head title={t('setup.household')} sub={t('setup.householdSub')} />
          {cannotSend(DEFAULT_SERVER) && (
            <div className="card lit stack" role="note" style={{ gap: 6 }}>
              <span className="subtitle">{t('setup.browser')}</span>
              <span className="label">{t('setup.browserSub')}</span>
            </div>
          )}
          <button
            className="btn primary xl block"
            onClick={() => {
              setHome({ server: DEFAULT_SERVER, topic: newHouseholdTopic(), isNew: true });
              next(2);
            }}
          >
            {t('setup.create')} <Icon name="arrow" />
          </button>
          <div className="card stack">
            <label className="field">
              <span className="subtitle">{t('setup.join')}</span>
              <input
                className="input code"
                value={code}
                placeholder={t('setup.codePlaceholder')}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={codeError}
                onKeyDown={(e) => e.key === 'Enter' && join()}
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeError(false);
                }}
              />
            </label>
            {codeError && (
              <span role="alert" style={{ color: 'var(--orange-soft)' }}>
                {t('setup.codeInvalid')}
              </span>
            )}
            <button className="btn block" onClick={join} disabled={!code.trim()}>
              {t('setup.joinGo')}
            </button>
          </div>
          <button className="card row" style={{ border: 0, cursor: 'pointer', textAlign: 'left' }} onClick={tryDemo}>
            <span className="disc fire">
              <Icon name="play" />
            </span>
            <span className="grow">
              <span className="subtitle">{t('setup.demo')}</span>
              <span className="label" style={{ display: 'block' }}>
                {t('setup.demoSub')}
              </span>
            </span>
          </button>
        </>
      )}

      {step === 2 && home && (
        <>
          <Head title={t(role === 'call' ? 'setup.name.call' : role === 'caregiver' ? 'setup.name.caregiver' : 'setup.name')} sub={t(`setup.nameWhy.${role === 'call' || role === 'caregiver' ? role : 'other'}`)} />
          <input className="input" style={{ minHeight: 68, fontSize: '1.4rem' }} autoFocus value={name} placeholder={t(role === 'call' || role === 'caregiver' ? 'setup.namePlaceholder' : 'setup.roomPlaceholder')} onChange={(e) => setName(e.target.value)} aria-label={t('setup.name')} />
          {role === 'call' && (
            <>
              <h2 className="eyebrow" style={{ marginTop: 12 }}>
                {t('setup.inputMode')}
              </h2>
              <div className="stack" style={{ gap: 8 }}>
                {MODES.map((m) => (
                  <button key={m} className="choice" aria-pressed={mode === m} onClick={() => setMode(m)}>
                    {t(`setup.mode.${m}`)}
                  </button>
                ))}
              </div>
              {mode !== 'touch' && mode !== 'dwell' && (
                <div
                  className={`card row ${testedKey ? 'lit' : ''}`}
                  tabIndex={0}
                  role="button"
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') return;
                    e.preventDefault();
                    setTestedKey(e.key === ' ' ? 'Space' : e.key);
                    scene.kick(0.8);
                    chime('sent');
                  }}
                  onClick={() => {
                    setTestedKey(t('setup.click'));
                    scene.kick(0.8);
                    chime('sent');
                  }}
                >
                  <span className={`disc ${testedKey ? 'fire' : ''}`}>
                    <Icon name={testedKey ? 'check' : 'bell'} />
                  </span>
                  <span className="grow strong">{testedKey ? t('setup.switchWorks', { key: testedKey }) : t('setup.testSwitch')}</span>
                </div>
              )}
            </>
          )}
          <button className="btn primary xl block push" onClick={() => (home.isNew ? next(3) : void finish())}>
            {home.isNew ? t('common.next') : t('setup.finish')} <Icon name="arrow" />
          </button>
        </>
      )}

      {step === 3 && home && (
        <>
          <Head title={t('setup.invite')} sub={t('setup.ntfyApp')} />
          <div className="card xl stack" style={{ alignItems: 'center', gap: 20 }}>
            <Qr text={`${home.server}/${home.topic}`} label={t('settings.code')} />
            <span className="code" style={{ textAlign: 'center' }}>
              {formatTopic(home.topic)}
            </span>
            <button className="chip" onClick={() => void navigator.clipboard?.writeText(formatTopic(home.topic)).then(() => chime('tap'))}>
              {t('setup.copy')}
            </button>
          </div>
          <p className="label">{t('setup.inviteApp')}</p>
          <button className="btn primary xl block push" onClick={() => void finish()}>
            {t('setup.finish')} <Icon name="arrow" />
          </button>
        </>
      )}
    </main>
  );
}

function Head({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <section className="stack" style={{ gap: 12, padding: '26px 0 8px' }}>
      <h1 className="display">{title}</h1>
      <p className="body muted">{sub}</p>
    </section>
  );
}
