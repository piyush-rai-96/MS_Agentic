import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Header } from 'impact-ui/Header';
import { Sidebar } from 'impact-ui/Sidebar';
import { getCurrentUser, logout } from '../auth';
import IrisChat from './IrisChat';
import { IrisContext } from './irisContext';

/**
 * Post-login chrome: impact-ui Sidebar + Header around page content.
 * Each route may define `path`; clicking it navigates there.
 * Pages that pass `irisProduct` get the "Ask Iris" button. With `irisMode`, the button starts
 * that guided workflow the first time and returns to the same conversation after that.
 */
export default function AppShell({ routes, activeRoute, headerProps, irisProduct, irisMode, irisNotification, irisAlert, children }) {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [irisOpen, setIrisOpen] = useState(false);
  const [irisRequest, setIrisRequest] = useState(null);
  const iris = useMemo(
    () => ({
      openIris: (mode = 'general', intent = undefined) => {
        setIrisRequest({ mode, intent, at: Date.now() });
        setIrisOpen(true);
      },
    }),
    [],
  );

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleAskIris = () => {
    // A live strategy alert takes priority: the icon opens the Strategy Health flow full screen.
    if (!irisOpen && irisAlert?.active) iris.openIris(irisAlert.mode ?? 'health', irisAlert.intent);
    else if (!irisOpen && irisMode && !irisRequest) iris.openIris(irisMode);
    else setIrisOpen((open) => !open);
  };

  const handleNotification = () => {
    if (!irisNotification) return;
    iris.openIris(irisNotification.mode, irisNotification.intent);
    irisNotification.onOpen?.();
  };

  const handleRouteChange = (route) => {
    setSidebarOpen(false);
    if (route.path) navigate(route.path);
  };

  return (
    <div className={`app-shell${irisAlert?.active ? ' has-iris-alert' : ''}`} data-iris-alert={irisAlert?.active ? irisAlert.count ?? 1 : undefined}>
      <Sidebar
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        handleClose={() => setSidebarOpen((open) => !open)}
        routes={routes}
        visibleModulesCount={routes.length}
        parentActive={activeRoute}
        handleParentRouteChange={handleRouteChange}
        handleChildRouteChange={(_, child) => handleRouteChange(child)}
        handleLogOut={handleLogout}
        isMemoryRouter={false}
      />

      <div className="app-main">
        <Header
          userName={user?.name}
          handleLogoClick={() => navigate('/home')}
          showNotificationIcon
          notificationIndicator={Boolean(irisNotification?.indicator)}
          handleNotificationClick={irisNotification ? handleNotification : undefined}
          showHelpIcon={false}
          showMessageIcon={false}
          showChatBotIcon={Boolean(irisProduct)}
          handleChatBotClick={handleAskIris}
          dropMenuOptions={[{ label: user?.name ?? 'User' }, { label: 'Log out', onClick: handleLogout }]}
          {...headerProps}
        />

        <IrisContext.Provider value={iris}>
          <main className="app-content">{children}</main>
        </IrisContext.Provider>
      </div>

      {irisProduct && (
        <IrisChat open={irisOpen} onOpenChange={setIrisOpen} product={irisProduct} request={irisRequest} onNavigate={navigate} />
      )}
    </div>
  );
}
