import { useCallback, useEffect, useState } from 'react';
import { ensureDatabaseSeeded } from './db/seedLoader';
import { useSettings } from './services/settingsStore';
import type { AppTab, ToeicTopic } from './types/vocab';
import { BootstrapScreen } from './components/BootstrapScreen';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { StudyPage } from './pages/StudyPage';
import { GamesPage } from './pages/GamesPage';
import { TopicsLibraryPage } from './pages/TopicsLibraryPage';
import { JournalPage } from './pages/JournalPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const { settings, updateSettings } = useSettings();

  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [total, setTotal] = useState(3472);
  const [message, setMessage] = useState('Đang khởi tạo cơ sở dữ liệu cục bộ...');
  const [bootError, setBootError] = useState('');

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [studyTopic, setStudyTopic] = useState<ToeicTopic | 'ALL'>('ALL');
  const [inActiveGame, setInActiveGame] = useState(false);

  const runBootstrap = useCallback(async () => {
    setBootError('');
    try {
      await ensureDatabaseSeeded((cur, max, msg) => {
        setLoaded(cur);
        setTotal(max);
        setMessage(msg);
      });
      setReady(true);
    } catch (err) {
      setBootError(
        `Không thể khởi tạo IndexedDB: ${(err as Error)?.message || 'Lỗi trình duyệt'}. Vui lòng tải lại trang hoặc kiểm tra chế độ ẩn danh.`
      );
    }
  }, []);

  useEffect(() => {
    void runBootstrap();
  }, [runBootstrap]);

  useEffect(() => {
    if (activeTab !== 'games' && inActiveGame) {
      setInActiveGame(false);
    }
  }, [activeTab, inActiveGame]);

  const handleStartStudy = (topic: ToeicTopic | 'ALL') => {
    setStudyTopic(topic);
    setActiveTab('study');
  };

  if (!ready) {
    return (
      <BootstrapScreen
        loaded={loaded}
        total={total}
        message={message}
        error={bootError}
        onRetry={() => void runBootstrap()}
      />
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      settings={settings}
      onSelectTab={(tab) => setActiveTab(tab)}
      hideChrome={activeTab === 'study' || (activeTab === 'games' && inActiveGame)}
    >
      {activeTab === 'dashboard' && (
        <DashboardPage
          settings={settings}
          onStartStudy={handleStartStudy}
          onGoGames={() => setActiveTab('games')}
          onGoTopics={() => setActiveTab('topics')}
          onGoJournal={() => setActiveTab('journal')}
          onGoSettings={() => setActiveTab('settings')}
        />
      )}

      {activeTab === 'study' && (
        <StudyPage
          topic={studyTopic}
          settings={settings}
          onUpdateSettings={updateSettings}
          onExit={() => setActiveTab('dashboard')}
          onOpenSettings={() => setActiveTab('settings')}
        />
      )}

      {activeTab === 'games' && (
        <GamesPage
          settings={settings}
          onUpdateSettings={updateSettings}
          onPlayingChange={setInActiveGame}
          onGoStudy={() => handleStartStudy('ALL')}
        />
      )}

      {activeTab === 'topics' && (
        <TopicsLibraryPage
          settings={settings}
          onStartStudy={handleStartStudy}
          onOpenSettings={() => setActiveTab('settings')}
        />
      )}

      {activeTab === 'journal' && <JournalPage settings={settings} />}

      {activeTab === 'settings' && (
        <SettingsPage settings={settings} onUpdateSettings={updateSettings} />
      )}
    </Layout>
  );
}

export default App;
