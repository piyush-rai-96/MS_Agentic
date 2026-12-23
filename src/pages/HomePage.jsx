import { useNavigate } from 'react-router-dom';
import { HomePage as ImpactHomePage } from 'impact-ui/HomePage';
import AppShell from '../components/AppShell';
import { getCurrentUser } from '../auth';
import { HomeIcon } from '../icons';

const SIDEBAR_ROUTES = [{ value: 'home', label: 'Home', icon: <HomeIcon />, path: '/home' }];

// Names must match impact-ui's product icon classes (e.g. "ADA Visual" -> .ADAVisual_icon).
const TOOLKIT_ITEMS = [
  {
    name: 'MarkSmart',
    description: 'AI-Native Markdown Optimization Solution',
    details: 'Optimize markdown depth and timing across the season to maximize sell-through and margin.',
    folderContent: ['Markdown workbench', 'Scenario planning', 'Performance reports'],
  },
  {
    name: 'PriceSmart',
    description: 'AI-Native Unified Life-Cycle Pricing Solution',
    details: 'Unify base, promotional, and markdown pricing decisions in a single AI-driven workflow.',
    folderContent: ['Price recommendations', 'Elasticity insights', 'Price simulations'],
  },
];

const SMART_AI_ITEMS = [
  { name: 'PlanSmart', description: 'AI-Native Merchandise Financial Planning Solution' },
  { name: 'SizeSmart', description: 'AI-Native Size Curve Optimization Solution' },
  { name: 'AssortSmart', description: 'AI-Native Assortment Planning Solution' },
  { name: 'InventorySmart', description: 'AI-Native End-to-End Inventory Management & Planning Solution' },
  { name: 'ADA Visual', description: 'AI-Native Forecast Visualization Engine' },
  { name: 'ItemSmart', description: 'AI-Native Item Planning Solution' },
];

const PRODUCT_ROUTES = {
  MarkSmart: '/marksmart/decision-dashboard',
};

export default function HomePage() {
  const navigate = useNavigate();
  const user = getCurrentUser();

  const handleLaunch = (item) => {
    const path = PRODUCT_ROUTES[item.name];
    if (path) navigate(path);
  };

  return (
    <AppShell routes={SIDEBAR_ROUTES} activeRoute="home" headerProps={{ title: 'IA Smart Platform' }}>
      <ImpactHomePage
        userName={user?.name?.split(' ')[0]}
        toolKitItems={TOOLKIT_ITEMS}
        smartAiItems={SMART_AI_ITEMS}
        onLaunchClick={handleLaunch}
      />
    </AppShell>
  );
}
