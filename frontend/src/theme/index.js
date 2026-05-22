import { darkTheme } from 'naive-ui';

export const themeOverrides = {
  common: {
    primaryColor: '#6366f1',
    primaryColorHover: '#818cf8',
    primaryColorPressed: '#4f46e5',
    primaryColorSuppl: '#818cf8',

    infoColor: '#22d3ee',
    infoColorHover: '#67e8f9',
    infoColorPressed: '#06b6d4',

    successColor: '#10b981',
    successColorHover: '#34d399',
    successColorPressed: '#059669',

    warningColor: '#f59e0b',
    warningColorHover: '#fbbf24',
    warningColorPressed: '#d97706',

    errorColor: '#f43f5e',
    errorColorHover: '#fb7185',
    errorColorPressed: '#e11d48',

    borderRadius: '10px',
    borderRadiusSmall: '6px',

    fontFamily: "'Inter', 'Inter Tight', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    fontFamilyMono: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",

    bodyColor: '#0a0e1a',
    cardColor: 'rgba(255, 255, 255, 0.03)',
    modalColor: '#0f1629',
    popoverColor: '#141b2d',
    tableColor: 'transparent',
    inputColor: 'rgba(255, 255, 255, 0.05)',
    actionColor: 'rgba(255, 255, 255, 0.03)',

    borderColor: 'rgba(255, 255, 255, 0.08)',
    dividerColor: 'rgba(255, 255, 255, 0.06)',

    textColorBase: '#e2e8f0',
    textColor1: '#f1f5f9',
    textColor2: '#e2e8f0',
    textColor3: '#94a3b8',
    textColorDisabled: '#475569',

    placeholderColor: '#64748b',
    placeholderColorDisabled: '#475569',

    iconColor: '#94a3b8',
    iconColorHover: '#e2e8f0',

    hoverColor: 'rgba(255, 255, 255, 0.05)',
    pressedColor: 'rgba(255, 255, 255, 0.08)',

    boxShadow1: '0 2px 8px rgba(0, 0, 0, 0.3)',
    boxShadow2: '0 4px 16px rgba(0, 0, 0, 0.4)',
    boxShadow3: '0 8px 32px rgba(0, 0, 0, 0.5)',
  },

  DataTable: {
    thColor: 'rgba(255, 255, 255, 0.03)',
    tdColor: 'transparent',
    tdColorHover: 'rgba(255, 255, 255, 0.03)',
    borderColor: 'rgba(255, 255, 255, 0.06)',
    thTextColor: '#94a3b8',
    thFontWeight: '600',
    borderRadius: '10px',
  },

  Card: {
    color: 'rgba(255, 255, 255, 0.03)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: '16px',
    paddingMedium: '24px',
  },

  Button: {
    borderRadiusMedium: '10px',
    borderRadiusSmall: '8px',
    borderRadiusLarge: '12px',
  },

  Input: {
    color: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderHover: '1px solid rgba(99, 102, 241, 0.5)',
    borderFocus: '1px solid rgba(99, 102, 241, 0.7)',
    boxShadowFocus: '0 0 0 2px rgba(99, 102, 241, 0.15)',
    borderRadius: '10px',
  },

  Tabs: {
    tabTextColorActiveLine: '#6366f1',
    tabTextColorHoverLine: '#818cf8',
    barColor: 'linear-gradient(90deg, #6366f1, #8b5cf6)',
  },

  Modal: {
    color: '#0f1629',
    borderRadius: '16px',
  },

  Tag: {
    borderRadius: '6px',
  },

  Menu: {
    color: 'transparent',
    itemColorActive: 'rgba(99, 102, 241, 0.15)',
    itemColorActiveHover: 'rgba(99, 102, 241, 0.2)',
    itemTextColor: '#94a3b8',
    itemTextColorActive: '#e2e8f0',
    itemTextColorActiveHover: '#ffffff',
    itemIconColor: '#64748b',
    itemIconColorActive: '#6366f1',
  },
};

export { darkTheme };
