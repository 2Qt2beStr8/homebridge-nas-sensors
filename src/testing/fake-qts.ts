import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** The answers are those of a TS-451 with QTS 4.2.2 (python-qnapstats, tests/responses/TS-451-4.2.2), cut down to the fields that the plugin reads. */
const HEAD = '<?xml version="1.0" encoding="UTF-8" ?>\n<QDocRoot version="1.0">\n';
const AUTH = '<authPassed><![CDATA[1]]></authPassed>';
const MODEL = '<model><modelName><![CDATA[TS-X51]]></modelName><internalModelName><![CDATA[TS-X51]]></internalModelName><platform><![CDATA[TS-NASX86]]></platform><customModelName><![CDATA[]]></customModelName><displayModelName><![CDATA[TS-451]]></displayModelName></model>\n<firmware><version><![CDATA[4.2.2]]></version><build><![CDATA[20161208]]></build><patch><![CDATA[0]]></patch><buildTime><![CDATA[2016/12/08]]></buildTime></firmware>\n';

export const DENIED = `${HEAD}<authPassed><![CDATA[0]]></authPassed></QDocRoot>\n`;
export const loginXml = (sid: string): string => `${HEAD}${AUTH}<authSid><![CDATA[${sid}]]></authSid><pw_status><![CDATA[0]]></pw_status><isAdmin><![CDATA[1]]></isAdmin><username><![CDATA[admin]]></username><groupname><![CDATA[administrators]]></groupname></QDocRoot>\n`;

export const SYSTEM_XML = `${HEAD}${AUTH}${MODEL}<func><name><![CDATA[S_MENU_40]]></name><ownContent><root>
<timezone><![CDATA[(GMT-05:00) Eastern Time(US &amp; Canada)]]></timezone><cpu_usage><![CDATA[2.3 %]]></cpu_usage><cpufan_count>0</cpufan_count>
<cpu_tempc>39</cpu_tempc>
<CPUTempWarnT><![CDATA[80]]></CPUTempWarnT><CPUTempErrT><![CDATA[85]]></CPUTempErrT><sys_tempc>38</sys_tempc>
<SysTempWarnT><![CDATA[60]]></SysTempWarnT><SysTempErrT><![CDATA[70]]></SysTempErrT><sysfan_count>1</sysfan_count>
<sysfan1>527</sysfan1>
<fan_fail1>0</fan_fail1>
<sysfan1_stat>0</sysfan1_stat>
<BusType>NAS</BusType>
<serial_number>Q---</serial_number>
<server_name><![CDATA[Apollo]]></server_name>
</root>
</ownContent>
</func>
</QDocRoot>
`;

const entry = (bay: number, celsius: number): string => `<entry><Disk_Status><![CDATA[0]]></Disk_Status><HDNo><![CDATA[0:${bay}]]></HDNo><Vendor><![CDATA[WDC WD30EFRX-68EUZN0 82.00A82]]></Vendor><Health><![CDATA[OK]]></Health><Capacity><![CDATA[2.73 TB]]></Capacity><Temperature><oC><![CDATA[${celsius}]]></oC></Temperature>
<Model><![CDATA[WD30EFRX-68EUZN0]]></Model><hd_is_ssd><![CDATA[0]]></hd_is_ssd></entry>\n`;
export const DISKS_XML = `${HEAD}${AUTH}${MODEL}<Disk_Info>${[entry(1, 32), entry(2, 32), entry(3, 31), entry(4, 28)].join('')}</Disk_Info>
</QDocRoot>
`;

export const VOLUMES_XML = `${HEAD}${AUTH}${MODEL}<volumeList><volume><volumeStat><![CDATA[raid5]]></volumeStat><volumeDisks><![CDATA[ 1,2,3]]></volumeDisks><volumeStatus><![CDATA[0]]></volumeStatus><Progress><![CDATA[100]]></Progress><volumeValue><![CDATA[1]]></volumeValue><freeSize><![CDATA[804]]></freeSize><fstype><![CDATA[9]]></fstype><volumeLabel><![CDATA[DataVol1]]></volumeLabel><is_default_volume><![CDATA[1]]></is_default_volume></volume>
</volumeList>
<volumeUseList><volumeUse><volumeValue><![CDATA[1]]></volumeValue><total_size><![CDATA[5934928510976]]></total_size><free_size><![CDATA[865955594240]]></free_size><folder_element><sharename><![CDATA[Multimedia]]></sharename><used_size><![CDATA[602112]]></used_size></folder_element>
<folder_element><sharename><![CDATA[System Reserved]]></sharename><used_size><![CDATA[25579089920]]></used_size><type><![CDATA[system]]></type></folder_element>
<found_quota><![CDATA[0]]></found_quota></volumeUse>
<volumeUse><volumeValue><![CDATA[2]]></volumeValue><total_size><![CDATA[0]]></total_size><free_size><![CDATA[0]]></free_size><folder_element></folder_element>
<found_quota><![CDATA[0]]></found_quota></volumeUse>
</volumeUseList>
</QDocRoot>
`;

const SYSTEM_PATH = '/cgi-bin/management/manaRequest.cgi?subfunc=sysinfo&hd=no&multicpu=1';
const DISKS_PATH = '/cgi-bin/disk/qsmart.cgi?func=all_hd_data';
const VOLUMES_PATH = '/cgi-bin/management/chartReq.cgi?chart_func=disk_usage&disk_select=all&include=all';

/** A QTS that answers like the real one: a form for the login, XML with authPassed, the session ID in the address. */
export class FakeQts {
  readonly username = 'homebridge';
  readonly password = 'correct horse battery';
  /** Method and path of every request. */
  readonly requests: string[] = [];
  /** The address of every request, with its query. */
  readonly urls: string[] = [];
  /** Every session ID that has been handed out. */
  readonly issued: string[] = [];
  logins = 0;
  twoFactor = false;
  /** The login answers with a valid QDocRoot that has neither authPassed nor authSid. */
  emptyLogin = false;
  /** No session is accepted, even a new one. */
  rejectSessions = false;
  /** The disk page answers with status 500. */
  breakDisks = false;
  /** Not a NAS: the answer is a web page. */
  webPage = false;
  /** A QDocRoot, but nothing that makes sense. */
  nonsense = false;
  private readonly sessions = new Set<string>();
  private readonly server: Server;

  private constructor() {
    this.server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const url = new URL(request.url ?? '/', this.address);
        this.requests.push(`${request.method ?? ''} ${url.pathname}`);
        this.urls.push(request.url ?? '');
        const [status, body] = this.answer(request.method ?? '', url, Buffer.concat(chunks).toString('utf8'));
        response.writeHead(status, { 'content-type': this.webPage ? 'text/html' : 'text/xml' });
        response.end(body);
      });
    });
  }

  static async start(): Promise<FakeQts> {
    const fake = new FakeQts();
    await new Promise<void>(resolve => fake.server.listen(0, '127.0.0.1', resolve));
    return fake;
  }

  get address(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** The sessions end, as if the NAS had been restarted. */
  expire(): void {
    this.sessions.clear();
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>(resolve => this.server.close(() => resolve()));
  }

  private answer(method: string, url: URL, body: string): [number, string] {
    if (this.webPage) {
      return [200, '<html>Not a NAS</html>'];
    }
    if (url.pathname === '/cgi-bin/authLogin.cgi') {
      this.logins++;
      if (this.twoFactor) {
        return [200, `${HEAD}<authPassed><![CDATA[0]]></authPassed><need_2sv><![CDATA[1]]></need_2sv></QDocRoot>\n`];
      }
      if (this.emptyLogin) {
        return [200, `${HEAD}</QDocRoot>\n`];
      }
      const form = new URLSearchParams(body);
      const password = Buffer.from(form.get('pwd') ?? '', 'base64').toString('utf8');
      if (method !== 'POST' || form.get('user') !== this.username || password !== this.password) {
        return [200, DENIED];
      }
      const sid = randomUUID().replaceAll('-', '');
      this.sessions.add(sid);
      this.issued.push(sid);
      return [200, loginXml(sid)];
    }
    const sid = url.searchParams.get('sid');
    if (this.rejectSessions || sid === null || !this.sessions.has(sid)) {
      return [200, DENIED];
    }
    if (this.nonsense) {
      return [200, `${HEAD}${AUTH}</QDocRoot>\n`];
    }
    const query = new URLSearchParams(url.search);
    query.delete('sid');
    const page = `${url.pathname}?${query.toString()}`;
    if (page === SYSTEM_PATH) {
      return [200, SYSTEM_XML];
    }
    if (page === DISKS_PATH) {
      return this.breakDisks ? [500, `${HEAD}${AUTH}</QDocRoot>\n`] : [200, DISKS_XML];
    }
    if (page === VOLUMES_PATH) {
      return [200, VOLUMES_XML];
    }
    return [404, '<html>Not Found</html>'];
  }
}
