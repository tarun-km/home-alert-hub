import { AppProvider, useApp } from './app-context';
import { SceneCanvas } from './ui/SceneView';
import { Setup } from './screens/Setup';
import { SettingsScreen } from './screens/Settings';
import { MetricsScreen } from './screens/Metrics';
import { CallRole } from './roles/CallRole';
import { SoundRole } from './roles/SoundRole';
import { CaregiverRole } from './roles/CaregiverRole';
import { NightRole } from './roles/NightRole';
import { RelayRole } from './roles/RelayRole';

function Light() {
  const { settings } = useApp();
  const system = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return <SceneCanvas still={settings.a11y.reduceMotion || system} />;
}

function Router() {
  const { settings, screen } = useApp();
  if (!settings.setupDone) return <Setup />;
  if (screen === 'settings') return <SettingsScreen />;
  if (screen === 'metrics') return <MetricsScreen />;
  switch (settings.role) {
    case 'call':
      return <CallRole />;
    case 'sound':
      return <SoundRole />;
    case 'caregiver':
      return <CaregiverRole />;
    case 'night':
      return <NightRole />;
    case 'relay':
      return <RelayRole />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <Light />
      <Router />
    </AppProvider>
  );
}
