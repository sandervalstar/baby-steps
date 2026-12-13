migrate((app) => {
  const collection = app.findCollectionByNameOrId("entries");
  collection.fields.add(new TextField({ name: "mediaRevision", max: 32 }));
  app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("entries");
  collection.fields.removeByName("mediaRevision");
  app.save(collection);
});
