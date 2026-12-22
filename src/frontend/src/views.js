// Every page: where it is, what it's called and how it relates to the selected
// instance. A page that requires one redirects to Instances while none is
// configured. `optional` also shows something without one, and `none` covers
// every instance, so it stays reachable when the selected one needs a sign-in.
export const VIEWS = [
    { path: '/dashboard', icon: 'dashboard', titleKey: 'pages.dashboard', navKey: 'sidebar.nav.dashboard', instance: 'required' },
    { path: '/routes', icon: 'routes', titleKey: 'pages.routes', navKey: 'sidebar.nav.routes', instance: 'required' },
    { path: '/caddyfile', icon: 'caddyfile', titleKey: 'pages.caddyfile', navKey: 'sidebar.nav.caddyfile', instance: 'required' },
    { path: '/tls', icon: 'tls', titleKey: 'pages.tls', navKey: 'sidebar.nav.tls', instance: 'required' },
    { path: '/logs', icon: 'logs', titleKey: 'pages.logs', navKey: 'sidebar.nav.logs', instance: 'optional' },
    { path: '/metrics', icon: 'metrics', titleKey: 'pages.metrics', navKey: 'sidebar.nav.metrics', instance: 'required' },
    { path: '/notifications', icon: 'notifications', titleKey: 'pages.notifications', navKey: 'sidebar.nav.notifications', instance: 'none' },
    { path: '/instances', icon: 'instances', titleKey: 'pages.instances', navKey: 'sidebar.nav.instances', instance: 'none' },
];

export function viewAt(pathname) {
    const path = '/' + pathname.split('/')[1];
    return VIEWS.find(view => view.path === path) || VIEWS[0];
}
