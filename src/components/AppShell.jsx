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
 * Pages that pass `irisProduct` get the "Ask Iris" button and its side panel.
 */
export default function AppShell({ routes, activeRoute, headerProps, irisProduct, children }) {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [irisOpen, setIrisOpen] = useState(false);
  const [irisRequest, setIrisRequest] = useState(null);
  const iris = useMemo(
    () => ({
      openIris: (mode = 'general') => {
        setIrisRequest({ mode, at: Date.now() });
        setIrisOpen(true);
      },
    }),
    [],
  );

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleRouteChange = (route) => {
    setSidebarOpen(false);
    if (route.path) navigate(route.path);
  };

  return (
    <div className="app-shell">
      <Sidebar
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        handleClose={() => setSidebarOpen((open) => !open)}
        routes={routes}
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
          showHelpIcon={false}
          showMessageIcon={false}
          showChatBotIcon={Boolean(irisProduct)}
          handleChatBotClick={() => setIrisOpen((open) => !open)}
          dropMenuOptions={[{ label: user?.name ?? 'User' }, { label: 'Log out', onClick: handleLogout }]}
          {...headerProps}
        />

        <IrisContext.Provider value={iris}>
          <main className="app-content">{children}</main>
        </IrisContext.Provider>
      </div>

      {irisProduct && (
        <IrisChat open={irisOpen} onOpenChange={setIrisOpen} product={irisProduct} request={irisRequest} />
      )}
    </div>
  );
}
