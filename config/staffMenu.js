/**
 * FILE: config/staffMenu.js — The staff menu AND the staff pages it links to, in one list
 *
 * PURPOSE: index.js mounts each page's router from this list, and views/partials/adminNav.ejs draws the
 *          menu from the same list. A menu item whose routes file isn't in the code yet is not mounted and
 *          not shown (a warning is logged), so the menu can never link to a page that doesn't exist.
 *
 * ADDING A PAGE: add one item here with its routes file. No separate app.use() in index.js, no menu edit.
 *
 * ITEM: { key (activeNav), label, href (mount path + link), icon (views/partials/icon.ejs),
 *         routes (file in routes/, without .js) }
 * GROUP: { heading, adminOnly (only admins see the group; the routes enforce it too), items }
 * USED BY: index.js (mountStaffPages), views/partials/adminNav.ejs (app.locals.staffMenu)
 */

const fs = require('fs');
const path = require('path');

const GROUPS = [
  { heading: 'Workspace', items: [
    { key: 'crm', label: 'Inquiries & contacts', href: '/admin/crm', icon: 'inbox', routes: 'crm.routes' },
    { key: 'projects', label: 'Projects', href: '/admin/projects', icon: 'folder', routes: 'projects.routes' },
    { key: 'content', label: 'Site content', href: '/admin/content', icon: 'file-text', routes: 'cms.routes' },
    { key: 'consent', label: 'Photos & consent', href: '/admin/consent', icon: 'shield-check', routes: 'consent.routes' },
    { key: 'updates', label: 'Donor updates', href: '/admin/updates', icon: 'mail', routes: 'updates.routes' },
  ] },
  { heading: 'Field', items: [
    { key: 'field', label: 'Field app', href: '/field', icon: 'map-pin', routes: 'field.routes' },
    { key: 'review', label: 'Review queue', href: '/staff/review', icon: 'clipboard-check', routes: 'review.routes' },
    { key: 'results', label: 'Results', href: '/staff/results', icon: 'chart', routes: 'results.routes' },
  ] },
  { heading: 'Manage', adminOnly: true, items: [
    { key: 'team', label: 'Team access', href: '/admin/team', icon: 'users', routes: 'team.routes' },
  ] },
];

const ROUTES_DIR = path.join(__dirname, '..', 'routes');

/**
 * Mount every staff page whose routes file exists, and return the menu with only those pages.
 * @param {import('express').Express} app
 * @returns {object[]} groups for adminNav.ejs (items without a page are left out)
 */
function mountStaffPages(app) {
  return GROUPS.map((group) => {
    const items = group.items.filter((item) => {
      const file = path.join(ROUTES_DIR, `${item.routes}.js`);
      if (!fs.existsSync(file)) {
        console.warn(`Staff menu: "${item.label}" (${item.href}) is hidden because routes/${item.routes}.js doesn't exist yet.`);
        return false;
      }
      app.use(item.href, require(file));
      return true;
    }).map(({ routes, ...shown }) => shown); // eslint-disable-line no-unused-vars
    return { ...group, items };
  }).filter((group) => group.items.length);
}

module.exports = { mountStaffPages, GROUPS };
