migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.listRule = "id = @request.auth.id";
  users.viewRule = "id = @request.auth.id";
  users.createRule = "";
  users.updateRule = "id = @request.auth.id";
  users.deleteRule = null;
  users.fields.add(new TextField({ name: "name", required: true, max: 100 }));
  users.passwordAuth.enabled = true;
  users.passwordAuth.identityFields = ["email"];
  users.authToken.duration = 604800;
  app.save(users);
  const babies = new Collection({
    name: "babies", type: "base",
    fields: [
      { name: "name", type: "text", required: true, max: 100 },
      { name: "birthday", type: "date", required: true },
      { name: "owner", type: "relation", collectionId: users.id, required: true, maxSelect: 1 },
    ],
  });
  app.save(babies);
  const memberships = new Collection({
    name: "memberships", type: "base",
    fields: [
      { name: "baby", type: "relation", collectionId: babies.id, required: true, maxSelect: 1, cascadeDelete: true },
      { name: "user", type: "relation", collectionId: users.id, required: true, maxSelect: 1, cascadeDelete: true },
      { name: "name", type: "text", required: true, max: 100 },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_member ON memberships (baby, user)"],
    createRule: null, updateRule: null,
    listRule: '@request.auth.id != "" && (baby.owner = @request.auth.id || user = @request.auth.id)',
    viewRule: '@request.auth.id != "" && (baby.owner = @request.auth.id || user = @request.auth.id)',
    deleteRule: '@request.auth.id != "" && (baby.owner = @request.auth.id || user = @request.auth.id)',
  });
  app.save(memberships);
  const access = '@request.auth.id != "" && (owner = @request.auth.id || (memberships_via_baby.user ?= @request.auth.id))';
  babies.listRule = access;
  babies.viewRule = access;
  babies.createRule = '@request.auth.id != "" && owner = @request.auth.id';
  babies.updateRule = 'owner = @request.auth.id && @request.body.owner:changed = false';
  babies.deleteRule = 'owner = @request.auth.id';
  app.save(babies);
  const entryAccess = '@request.auth.id != "" && (baby.owner = @request.auth.id || baby.memberships_via_baby.user ?= @request.auth.id)';
  const entries = new Collection({
    name: "entries", type: "base",
    listRule: entryAccess, viewRule: entryAccess,
    createRule: entryAccess + ' && author = @request.auth.id',
    updateRule: entryAccess + ' && @request.body.baby:changed = false && @request.body.author:changed = false',
    deleteRule: entryAccess,
    fields: [
      { name: "baby", type: "relation", collectionId: babies.id, required: true, maxSelect: 1, cascadeDelete: true },
      { name: "author", type: "relation", collectionId: users.id, required: true, maxSelect: 1 },
      { name: "kind", type: "select", required: true, maxSelect: 1, values: ["bottle", "nursing", "diaper", "sleep", "tummy", "pumping", "solids", "activity", "growth", "temperature", "medicine", "vaccine", "milestone", "journal"] },
      { name: "time", type: "date", required: true },
      { name: "title", type: "text", max: 200 },
      { name: "category", type: "text", max: 100 },
      { name: "note", type: "text", max: 2000 },
      ...["amountMl", "durationMs", "leftMs", "rightMs", "weightKg", "lengthCm", "headCm", "temperatureC", "dose"].map(name => ({ name, type: "number", min: 0 })),
      { name: "doseUnit", type: "text", max: 30 },
      { name: "mediaLink", type: "url", onlyDomains: ["photos.google.com", "photos.app.goo.gl"] },
      { name: "hasLocalMedia", type: "bool" },
    ],
    indexes: ["CREATE INDEX idx_entry_day ON entries (baby, time)"],
  });
  app.save(entries);
  app.save(new Collection({
    name: "invitations", type: "base",
    listRule: 'baby.owner = @request.auth.id', viewRule: 'baby.owner = @request.auth.id',
    createRule: null, updateRule: null, deleteRule: 'baby.owner = @request.auth.id',
    fields: [
      { name: "baby", type: "relation", collectionId: babies.id, required: true, maxSelect: 1, cascadeDelete: true },
      { name: "token", type: "text", required: true, max: 64 },
      { name: "expires", type: "date", required: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_invite_token ON invitations (token)"],
  }));
  const settings = app.settings();
  settings.meta.appName = "BabySteps";
  app.save(settings);
}, (app) => {
  for (const name of ["invitations", "entries", "memberships", "babies", "users"]) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
