/**
 * First run. Three short steps, one decision per screen:
 * 1. Who will use this device (this picks the whole interface).
 * 2. Connect the household (new code, join with a code, or try the demo).
 * 3. Name and a role-specific check (switch test, alarm unlock).
 */
import { useState } from 'react';
import { useApp } from '../app-context';
import { formatTopic, newHouseholdTopic, parseHouseholdCode } from '../core/ids';
import { DEFAULT_SERVER } from '../core/store';
import type { InputMode, Role } from '../core/types';
import { DEMO_TOPIC, demoSettings } from '../demo';
import { LANGUAGES, setLanguage, t, type Language } from '../i18n';
import { askNotificationPermission } from '../platform/device';
import { unlockAudio } from '../platform/sound';
import { Icon, Logo, type IconName } from '../ui/icons';
import { Pills } from '../ui/kit';
import { Qr } from '../ui/Qr';

const ROLES: { role: Role; icon: IconName }[] = [
  { role: 'call', icon: 'bell' },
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
  const [joined, setJoined] = useState<{ server: string; topic: string } | null>(null);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<InputMode>(settings.input.mode);
  const [testedKey, setTestedKey] = useState<string | null>(null);

  const setLang = (l: Language) => {
    setLanguage(l);
    update({ language: l });
  };

  const createHousehold = () => {
    setJoined({ server: DEFAULT_SERVER, topic: newHouseholdTopic() });
    setStep(2);
  };
  const joinHousehold = () => {
    const parsed = parseHouseholdCode(code, DEFAULT_SERVER);
    if (!parsed) {
      setCodeError(true);
      return;
    }
    setJoined(parsed);
    setStep(2);
  };
  const tryDemo = () => update((s) => ({ ...demoSettings(role, s), deviceId: s.deviceId, language: s.language }));

  const finish = async () => {
    if (role === 'caregiver') {
      await unlockAudio();
      void askNotificationPermission();
    }
    update((s) => ({
      ...s,
      role,
      setupDone: true,
      server: joined?.server ?? s.server,
      topic: joined?.topic ?? s.topic,
      deviceName: name.trim() || t(`role.${role}.short`),
      input: { ...s.input, mode: role === 'call' ? mode : 'touch' },
    }));
  };

  return (
    <main className="shell" aria-label={t('appName')}>
      <header className="topbar">
        <div className="brand">
          <Logo size={34} />
          <span>{t('appName')}</span>
        </div>
        <Pills label={t('setup.language')} value={settings.language} onChange={setLang} options={LANGUAGES.map((l) => ({ value: l.code, label: l.name }))} />
      </header>

      {step === 0 && (
        <>
          <section className="stack" style={{ gap: 12, marginTop: 12 }}>
            <span className="eyebrow">{t('tagline')}</span>
            <h1 className="display">{t('setup.welcome')}</h1>
            <p className="body muted">{t('setup.welcomeSub')}</p>
          </section>
          <section className="stack" aria-label={t('setup.who')}>
            <h2 className="subtitle">{t('setup.who')}</h2>
            {ROLES.map((r) => (
              <button key={r.role} className="role-card" aria-pressed={role === r.role} onClick={() => setRole(r.role)}>
                <span className="icon-wrap">
                  <Icon name={r.icon} />
                </span>
                <span className="stack" style={{ gap: 4 }}>
                  <span className="subtitle">{t(`role.${r.role}`)}</span>
                  <span className="label">{t(`role.${r.role}.who`)}</span>
                </span>
              </button>
            ))}
          </section>
          <button className="btn primary xl block" onClick={() => setStep(1)}>
            {t('common.next')} <Icon name="arrow" />
          </button>
        </>
      )}

      {step === 1 && (
        <>
          <section className="stack" style={{ gap: 10 }}>
            <span className="eyebrow">{t(`role.${role}`)}</span>
            <h1 className="title">{t('setup.household')}</h1>
            <p className="body muted">{t('setup.householdSub')}</p>
          </section>
          <button className="btn primary xl block" onClick={createHousehold}>
            <Icon name="plus" /> {t('setup.create')}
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
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeError(false);
                }}
              />
            </label>
            {codeError && (
              <span className="label" role="alert" style={{ color: 'var(--orange-soft)' }}>
                {t('setup.codeInvalid')}
              </span>
            )}
            <button className="btn block" onClick={joinHousehold} disabled={!code.trim()}>
              {t('setup.join')}
            </button>
          </div>
          <div className="card stack">
            <span className="subtitle">{t('setup.demo')}</span>
            <span className="label">{t('setup.demoSub')}</span>
            <button className="btn light block" onClick={tryDemo}>
              <Icon name="play" /> {t('setup.demo')}
            </button>
          </div>
          <button className="btn ghost" onClick={() => setStep(0)}>
            <Icon name="back" /> {t('common.back')}
          </button>
        </>
      )}

      {step === 2 && joined && (
        <>
          <section className="stack" style={{ gap: 10 }}>
            <span className="eyebrow">{t(`role.${role}`)}</span>
            <h1 className="title">{t('settings.code')}</h1>
          </section>
          {joined.topic !== DEMO_TOPIC && (
            <div className="card stack" style={{ alignItems: 'flex-start' }}>
              <span className="code">{formatTopic(joined.topic)}</span>
              <Qr text={`${joined.server}/${joined.topic}`} label={t('settings.code')} />
              <span className="label">{t('setup.ntfyApp')}</span>
            </div>
          )}
          <label className="field">
            <span className="subtitle">{t(role === 'call' ? 'setup.name.call' : role === 'caregiver' ? 'setup.name.caregiver' : 'setup.name')}</span>
            <input className="input" value={name} placeholder={t('setup.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
          </label>

          {role === 'call' && (
            <div className="card stack">
              <span className="subtitle">{t('setup.inputMode')}</span>
              <div className="list">
                {MODES.map((m) => (
                  <button key={m} className="role-card" style={{ minHeight: 64, marginBottom: 8 }} aria-pressed={mode === m} onClick={() => setMode(m)}>
                    <span>{t(`setup.mode.${m}`)}</span>
                  </button>
                ))}
              </div>
              <div
                className="card tight row spread"
                tabIndex={0}
                onKeyDown={(e) => {
                  e.preventDefault();
                  setTestedKey(e.key === ' ' ? 'Space' : e.key);
                }}
              >
                <span className="label">{testedKey ? t('setup.switchWorks', { key: testedKey }) : t('setup.testSwitch')}</span>
                {testedKey && <Icon name="check" />}
              </div>
            </div>
          )}

          <button className="btn primary xl block" onClick={() => void finish()}>
            {t('setup.finish')} <Icon name="arrow" />
          </button>
          <button className="btn ghost" onClick={() => setStep(1)}>
            <Icon name="back" /> {t('common.back')}
          </button>
        </>
      )}
    </main>
  );
}
