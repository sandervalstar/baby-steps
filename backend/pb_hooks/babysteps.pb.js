onRecordValidate((e) => {
  const r = e.record;
  const kind = r.getString("kind");
  const positive = (field, max) => {
    const value = r.getFloat(field);
    if (!(value > 0 && value <= max)) throw new BadRequestError(field + " is outside the supported range.");
  };
  if (new Date(r.getString("time")).getTime() > Date.now() + 5 * 60 * 1000) throw new BadRequestError("Log time is too far ahead. Check your device clock.");
  if (["bottle", "pumping"].includes(kind)) positive("amountMl", 2000);
  if (["nursing", "sleep", "tummy", "activity"].includes(kind)) positive("durationMs", 604800000);
  if (kind === "nursing" && Math.abs(r.getFloat("leftMs") + r.getFloat("rightMs") - r.getFloat("durationMs")) > 1) {
    throw new BadRequestError("Nursing duration must equal left and right active time.");
  }
  if (kind === "diaper" && !["Wet", "Dirty", "Both"].includes(r.getString("category"))) throw new BadRequestError("Choose a diaper type.");
  if (kind === "bottle" && !["Breast milk", "Formula"].includes(r.getString("category"))) throw new BadRequestError("Choose a milk type.");
  if (["solids", "medicine", "vaccine", "milestone", "journal", "activity"].includes(kind) && !r.getString("title").trim()) throw new BadRequestError("A title is required.");
  if (kind === "growth") {
    if (![r.getFloat("weightKg"), r.getFloat("lengthCm"), r.getFloat("headCm")].some(v => v > 0)) throw new BadRequestError("Enter at least one measurement.");
    if (r.getFloat("weightKg") > 100 || r.getFloat("lengthCm") > 250 || r.getFloat("headCm") > 100) throw new BadRequestError("Measurement is outside the supported range.");
  }
  if (kind === "temperature" && (r.getFloat("temperatureC") < 30 || r.getFloat("temperatureC") > 45)) throw new BadRequestError("Temperature must be between 30 and 45 C.");
  if (kind === "medicine") {
    positive("dose", 10000);
    if (!["ml", "mg", "drops", "tablets"].includes(r.getString("doseUnit"))) throw new BadRequestError("Choose a dose unit.");
  }
  const link = r.getString("mediaLink");
  if (link && !/^https:\/\/(photos\.google\.com|photos\.app\.goo\.gl)\//i.test(link)) throw new BadRequestError("Use an HTTPS Google Photos sharing link.");
  e.next();
}, "entries");

onRecordValidate((e) => {
  if (new Date(e.record.getString("birthday")).getTime() > Date.now()) throw new BadRequestError("Birthday cannot be in the future.");
  e.next();
}, "babies");

routerAdd("POST", "/api/babysteps/invite", (e) => {
  const body = e.requestInfo().body;
  const baby = e.app.findRecordById("babies", String(body.baby || ""));
  if (baby.getString("owner") !== e.auth.id) throw new ForbiddenError("Only the baby's owner can invite caregivers.");
  const invite = new Record(e.app.findCollectionByNameOrId("invitations"));
  invite.set("baby", baby.id);
  invite.set("token", $security.randomString(48));
  invite.set("expires", new Date(Date.now() + 7 * 86400000).toISOString());
  e.app.save(invite);
  return e.json(200, { token: invite.getString("token"), expires: invite.getString("expires"), id: invite.id });
}, $apis.requireAuth("users"));

routerAdd("POST", "/api/babysteps/accept", (e) => {
  const token = String(e.requestInfo().body.token || "");
  if (!/^[a-zA-Z0-9]{48}$/.test(token)) throw new BadRequestError("Invalid invitation.");
  let babyId = "";
  e.app.runInTransaction((tx) => {
    const invites = tx.findRecordsByFilter("invitations", "token = {:token}", "", 1, 0, { token });
    if (!invites.length) throw new BadRequestError("Invitation is expired, revoked or already used.");
    const invite = invites[0];
    if (new Date(invite.getString("expires")).getTime() < Date.now()) throw new BadRequestError("Invitation has expired.");
    babyId = invite.getString("baby");
    const baby = tx.findRecordById("babies", babyId);
    if (baby.getString("owner") !== e.auth.id) {
      const existing = tx.findRecordsByFilter("memberships", "baby = {:baby} && user = {:user}", "", 1, 0, { baby: babyId, user: e.auth.id });
      if (!existing.length) {
        const member = new Record(tx.findCollectionByNameOrId("memberships"));
        member.set("baby", babyId);
        member.set("user", e.auth.id);
        member.set("name", e.auth.getString("name"));
        tx.save(member);
      }
    }
    tx.delete(invite);
  });
  return e.json(200, { baby: babyId });
}, $apis.requireAuth("users"));
