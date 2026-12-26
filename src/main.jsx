import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { I18nProvider } from 'impact-ui';
import App from './App';
import appStyles from './index.css?inline';

// Impact UI adds its styles to <head> as its components load. Ours are added after them, so our
// overrides win in the production build exactly as they do in development.
const styleSheet = document.createElement('style');
styleSheet.textContent = appStyles;
document.head.appendChild(styleSheet);

// The assistant is branded "Ask IRIS"; Impact UI's built-in labels say "Iris".
const BRAND_MESSAGES = {
  'header.askIris': 'Ask IRIS',
  'chatBot.greeting.brand': 'Ask IRIS',
  'chatBot.irisIntro': 'I am IRIS, how can I help you today?',
  'chatBot.irisInputPlaceholder': 'Ask IRIS Anything',
  'chatBot.irisFooterText': 'IRIS can make mistakes.',
  'chatBot.irisThinking': 'IRIS is thinking',
};
const loadBrandMessages = () => BRAND_MESSAGES;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <I18nProvider loadMessages={loadBrandMessages}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </I18nProvider>
  </React.StrictMode>,
);
