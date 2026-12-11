// Boots a local steward-bank for the e2e tests: SQLite, dry-run SMS, seeded
// with one garden, one project, one task, one phone user, a garden manager,
// a plant and two upcoming events (one with the plant attached). Outgoing email
// is written to e2e/.outbox.jsonl instead of being sent.
//
// Run from the steward-bank checkout (playwright.config.js does this):
//   cd ../steward-bank && node ../garden-vue/e2e/backend-server.cjs
const fs = require('fs');
const path = require('path');

const OUTBOX = path.join(__dirname, '.outbox.jsonl');
const local = (mod) => require(path.resolve('node_modules', mod));

(async () => {
  const db = process.env.DATABASE_FILENAME;
  if (db && fs.existsSync(db)) fs.unlinkSync(db);
  fs.writeFileSync(OUTBOX, '');

  const _ = local('lodash');
  const { createStrapi } = local('@strapi/strapi');
  const app = await createStrapi().load();
  app.plugins.email.services.email.send = async (msg) => fs.appendFileSync(OUTBOX, JSON.stringify(msg) + '\n');

  // Permissions: production sets these in the admin; a fresh DB has none.
  const roleQuery = app.db.query('plugin::users-permissions.role');
  const roles = app.plugin('users-permissions').service('role');
  const grant = async (type, pick) => {
    const row = await roleQuery.findOne({ where: { type } });
    const role = await roles.findOne(row.id);
    for (const [mid, plugin] of Object.entries(role.permissions)) {
      if (!mid.startsWith('api::')) continue;
      for (const [name, ctrl] of Object.entries(plugin.controllers)) {
        for (const action of Object.keys(ctrl)) {
          if (pick(`${mid}.${name}`, action)) _.set(ctrl, action, { enabled: true, policy: '' });
        }
      }
    }
    await roles.updateRole(row.id, role);
    return row;
  };
  const PUBLIC = {
    'api::project.project': ['find', 'findOne'],
    'api::garden.garden': ['find', 'findOne'],
    'api::garden-task.garden-task': ['find', 'findOne', 'rsvpTask'],
    'api::plant.plant': ['find', 'findOne'],
    'api::volunteer-day.volunteer-day': ['getPublic'],
  };
  await grant('public', (uid, action) => (PUBLIC[uid] || []).includes(action));
  const authed = await grant('authenticated', () => true);

  const garden = await app.documents('api::garden.garden').create({
    data: { title: 'Franklin Bioswales', slug: 'franklin-bioswales', sms_slug: 'franklinbio' },
    status: 'published',
  });
  const gardenRow = await app.db.query('api::garden.garden').findOne({
    where: { documentId: garden.documentId, publishedAt: { $notNull: true } },
  });
  await app.db.query('api::project.project').create({
    data: {
      title: 'Franklin Bioswales — 10th & 11th Avenue', slug: 'franklin-10th-11th',
      review_status: 'APPROVED', garden: gardenRow.id, time_commitment: '4–6 hours',
    },
  });
  const phoneUser = await app.db.query('plugin::users-permissions.user').create({
    data: {
      username: 'phoneuser', email: 'phone-user@example.com', provider: 'local', confirmed: true,
      phoneNumber: '+15105550100', role: authed.id, firstName: 'Phone',
    },
  });
  await app.db.query('api::garden.garden').update({
    where: { id: gardenRow.id }, data: { volunteers: { connect: [phoneUser.id] } },
  });
  await app.documents('api::garden-task.garden-task').create({
    data: { title: 'Mulch the swale', garden: gardenRow.documentId, max_volunteers: 3, task_status: 'INITIALIZED' },
    status: 'published',
  });

  // Event plants: a manager to edit events, a plant, one event with the plant
  // attached and one without.
  const manager = await app.db.query('plugin::users-permissions.user').create({
    data: {
      username: 'eventmanager', email: 'event-manager@example.com', provider: 'local',
      confirmed: true, role: authed.id, firstName: 'Event',
    },
  });
  await app.db.query('api::garden.garden').update({
    where: { id: gardenRow.id }, data: { managers: { connect: [manager.id] } },
  });
  const sunchoke = await app.documents('api::plant.plant').create({
    data: { title: 'Sunchoke', latin: 'Helianthus tuberosus', slug: 'sunchoke', type: 'perennial' },
    status: 'published',
  });
  const soon = (days) => new Date(Date.now() + days * 86400000).toISOString();
  const eventData = { garden: garden.documentId, canceled: false, disabled: false, accessibility: 'Public', type: 'land_work' };
  await app.documents('api::volunteer-day.volunteer-day').create({
    data: { ...eventData, title: 'Sunchoke Harvest', startDatetime: soon(3), plants: [sunchoke.documentId] },
    status: 'published',
  });
  await app.documents('api::volunteer-day.volunteer-day').create({
    data: { ...eventData, title: 'Mulch Morning', startDatetime: soon(10) },
    status: 'published',
  });

  await app.start();
  console.log('E2E_READY');
})().catch((e) => { console.error(e); process.exit(1); });
