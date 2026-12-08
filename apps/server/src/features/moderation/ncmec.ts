// ncmec.ts — reporting child sexual abuse material to NCMEC's CyberTipline (18 U.S.C. § 2258A), as a US provider must.
//
// CriticalTable keeps no user files: a library item is a link, or the id of a file in the user's own cloud storage. So the
// report names where the file is, and the account holder who put it in their library as the one responsible, and says plainly
// that CriticalTable never held the file.
//
// Sending needs the credentials NCMEC gives registered providers (apps/server/.env):
//   NCMEC_USER, NCMEC_PASSWORD      HTTP Basic credentials for the Reporting API
//   NCMEC_ENV                       "test" (default, exttest.cybertip.org) or "production" (report.cybertip.org)
//   NCMEC_REPORTER_FIRST / _LAST / _EMAIL   the person at CriticalTable NCMEC may contact
// Without them, the admin page shows the same facts as text to paste into the public form at https://report.cybertip.org/.
//
// The XML follows NCMEC's Reporting API documentation (submit → finish). Its schema wasn't open to check against, so try the
// test environment first: it answers with what's wrong.

export type TipFacts = {
  /** CriticalTable's own report number */
  reportId: number;
  reportedAt: Date;
  takenDownAt: Date | null;
  provider: string; link: string; title: string | null; type: string;
  owner: { id: number | null; name: string; email: string; banned: boolean };
  details: string;
  appUrl: string;
};
export type CyberTip = {
  configured: boolean; environment: "test" | "production";
  /** NCMEC's report id */
  submit(facts: TipFacts): Promise<string>;
};

const BASE = { test: "https://exttest.cybertip.org/ispws", production: "https://report.cybertip.org/ispws" } as const;
const PROVIDERS: Record<string, string> = { link: "a web address", google: "Google Drive", onedrive: "Microsoft OneDrive" };

const esc = (s: string) => s.replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
const tag = (name: string, value: string | null | undefined) => (value ? `<${name}>${esc(value)}</${name}>` : "");

/** A web address for the file, when there is one. */
export function urlOf(provider: string, link: string): string | null {
  if (/^https?:\/\//i.test(link)) return link;
  if (provider === "google") return `https://drive.google.com/file/d/${encodeURIComponent(link)}/view`;
  return null;
}

/** Who is responsible and where the file is: the same words for the API and for the public form. */
export function tipText(f: TipFacts): string {
  const where = PROVIDERS[f.provider] ?? f.provider, url = urlOf(f.provider, f.link);
  return [
    `The holder of the CriticalTable account with the email ${f.owner.email} (display name "${f.owner.name}"${f.owner.id ? `, user id ${f.owner.id}` : ""})`
      + ` added to their library a file (${f.type}${f.title ? `, titled "${f.title}"` : ""}) that is stored at ${where}`
      + `${url ? `: ${url}` : `, file id ${f.link}`}.`,
    `CriticalTable (${f.appUrl}) is a virtual tabletop for role-playing games. It does not host or store users' files: it only keeps the link`
      + ` or file id that the account holder supplied, and fetches the file from where the account holder stored it when it is shown.`,
    `Another user reported the file as child sexual abuse material on ${f.reportedAt.toISOString()} (CriticalTable report ${f.reportId}).`
      + `${f.details ? ` Their words: "${f.details}".` : ""}`,
    f.takenDownAt
      ? `CriticalTable staff reviewed the report and removed the file from CriticalTable on ${f.takenDownAt.toISOString()}`
        + `${f.owner.banned ? "; the account was suspended" : ""}.`

      : `CriticalTable staff reviewed the report.`,
  ].join("\n\n");
}

/** The report for POST /submit. */
export function tipXml(f: TipFacts, reporter: { firstName: string; lastName: string; email: string }): string {
  const url = urlOf(f.provider, f.link), text = tipText(f);
  return `<?xml version="1.0" encoding="UTF-8"?>
<report xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://report.cybertip.org/ispws/xsd">
  <incidentSummary>
    <incidentType>Child Pornography (possession, manufacture, and distribution)</incidentType>
    <incidentDateTime>${f.reportedAt.toISOString()}</incidentDateTime>
  </incidentSummary>
  <internetDetails>
    <webPageIncident>
      ${url ? tag("url", url) : ""}
      ${tag("additionalInfo", `Stored at ${PROVIDERS[f.provider] ?? f.provider}${url ? "" : `, file id ${f.link}`}, not on CriticalTable's servers.`)}
    </webPageIncident>
  </internetDetails>
  <reporter>
    <reportingPerson>
      ${tag("firstName", reporter.firstName)}
      ${tag("lastName", reporter.lastName)}
      ${tag("email", reporter.email)}
    </reportingPerson>
  </reporter>
  <personOrUserReported>
    ${tag("screenName", f.owner.name)}
    <personOrUserReportedPerson>
      ${tag("email", f.owner.email)}
    </personOrUserReportedPerson>
    ${tag("espIdentifier", f.owner.id ? String(f.owner.id) : null)}
    ${tag("espService", "CriticalTable")}
  </personOrUserReported>
  ${tag("additionalInfo", text)}
</report>
`;
}

const field = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];

export function createCyberTip(env = process.env, http: typeof fetch = fetch): CyberTip {
  const environment = env.NCMEC_ENV === "production" ? "production" : "test";
  const reporter = { firstName: env.NCMEC_REPORTER_FIRST ?? "", lastName: env.NCMEC_REPORTER_LAST ?? "", email: env.NCMEC_REPORTER_EMAIL ?? "" };
  const configured = !!(env.NCMEC_USER && env.NCMEC_PASSWORD && reporter.firstName && reporter.lastName && reporter.email);
  const auth = `Basic ${Buffer.from(`${env.NCMEC_USER}:${env.NCMEC_PASSWORD}`).toString("base64")}`;
  const post = async (path: string, body: string, type: string) => {
    const res = await http(`${BASE[environment]}${path}`, { method: "POST", headers: { Authorization: auth, "Content-Type": type }, body });
    const xml = await res.text();
    if (!res.ok || field(xml, "responseCode") !== "0")
      throw new Error(`CyberTipline ${path}: ${res.status} ${field(xml, "responseDescription") ?? xml.slice(0, 300)}`);
    return xml;
  };
  return {
    configured, environment,
    async submit(f) {
      if (!configured) throw new Error("The CyberTipline isn't set up (NCMEC_… in apps/server/.env)");
      const id = field(await post("/submit", tipXml(f, reporter), "text/xml; charset=utf-8"), "reportId");
      if (!id) throw new Error("CyberTipline /submit gave no report id");
      await post("/finish", new URLSearchParams({ id }).toString(), "application/x-www-form-urlencoded");
      return id;
    },
  };
}
