// The pretend crew of `tiny-foremen demo` (demo.ts): it tells the server what Claude Code's hooks would, over and over.
//
//   three agents    each takes job after job: looks round, plans, sometimes calls a helper or a service, edits, tests
//                   (which fail now and then, and are mended), and has a rest
//   a fourth        comes once somebody is watching, builds a new folder, for which a tower goes up, and asks for an OK

export type Stage = {
  files: string[]; //                                      of the project
  hook: (body: Record<string, unknown>) => Promise<void>; // one hook of Claude Code's, but for its folder
  write: (file: string, text: string) => void; //          a real file: the city grows by those
  at: (file: string) => string; //                         its whole path
  wait: (ms: number) => Promise<void>;
  seen: () => Promise<void>; //                            until somebody opened the page
  over: () => boolean;
};

type Job = { what: string; folder: string; plan: string[]; helper?: string; first?: [tool: string, input: Record<string, unknown>]; fails?: true };
const JOBS: Job[][] = [
  [
    { what: 'Sign people out everywhere at once', folder: 'api/auth', plan: ['See how tokens are kept', 'End them all together', 'Test it'], helper: 'Explore', fails: true },
    { what: 'Show when a parcel arrives', folder: 'src/orders', plan: ['Read what an order knows', 'Work out the day', 'Test it'], first: ['WebSearch', { query: 'delivery day by postcode' }] },
    { what: 'Send receipts again', folder: 'src/emails', plan: ['Find the receipt', 'Add the button', 'Test it'] },
  ],
  [
    { what: 'Find products by colour', folder: 'src/search', plan: ['See how it ranks', 'Add the colours', 'Test it'], first: ['mcp__tickets__get_issue', { id: 'SHOP-212' }] },
    { what: 'Keep the basket on every device', folder: 'src/cart', plan: ['Read the storage', 'Save it with the account', 'Test it'], helper: 'Plan', fails: true },
    { what: 'Quicker product pages', folder: 'src/catalogue', plan: ['Measure them', 'Load less at first', 'Test it'], first: ['Bash', { command: 'npm run build' }] },
  ],
  [
    { what: 'Photos in reviews', folder: 'src/reviews', plan: ['See what a review holds', 'Take photos too', 'Test it'], helper: 'general-purpose' },
    { what: 'Refund part of an order', folder: 'src/payments', plan: ['Read the refunds', 'Allow a part', 'Test it'], first: ['mcp__payments__list_refunds', {}] },
    { what: 'Warn when stock runs low', folder: 'api/stock', plan: ['Read the levels', 'Send the warning', 'Test it'], first: ['Bash', { command: 'npm install zod' }], fails: true },
  ],
];
const TOWER = 'src/giftcards', FLOORS = ['cards.ts', 'balance.ts', 'redeem.ts'];

export async function play(stage: Stage): Promise<void> {
  await Promise.all([...JOBS.map((jobs, i) => works(stage, `demo-${i + 1}`, jobs, i * 1700)), builds(stage)]);
}

type Who = { agent_id?: string; agent_type?: string }; // nothing: the lead

class Session {
  private readonly stage: Stage;
  private readonly id: string;
  constructor(stage: Stage, id: string) { this.stage = stage; this.id = id; }
  say(event: string, more: Record<string, unknown> = {}): Promise<void> { return this.stage.hook({ session_id: this.id, hook_event_name: event, ...more }); }
  // One tool, which takes a while. ask: it needs the user's OK first, and gets it after so long.
  async use(tool: string, input: Record<string, unknown>, ms: number, { who = {}, fails = false, ask = 0 }: { who?: Who; fails?: boolean; ask?: number } = {}): Promise<void> {
    if (this.stage.over()) return;
    const call = { tool_name: tool, tool_input: input, ...who };
    await this.say('PreToolUse', call);
    if (ask) { await this.stage.wait(800); await this.say('PermissionRequest', call); await this.stage.wait(ask); }
    await this.stage.wait(ms);
    await this.say(fails ? 'PostToolUseFailure' : 'PostToolUse', call);
    await this.stage.wait(500);
  }
  read(file: string, who?: Who): Promise<void> { return this.use('Read', { file_path: this.stage.at(file) }, 3500, { ...(who ? { who } : {}) }); }
  edit(file: string, lines: number): Promise<void> { return this.use('Edit', { file_path: this.stage.at(file), old_string: 'before', new_string: Array.from({ length: lines }, (_, i) => `line ${i}`).join('\n') }, 5500); }
  plan(items: string[], done: number): Promise<void> { return this.use('TodoWrite', { todos: items.map((content, i) => ({ content, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending', activeForm: content })) }, 1200); }
}

async function works(stage: Stage, id: string, jobs: Job[], later: number): Promise<void> {
  const me = new Session(stage, id);
  await me.say('SessionStart');
  // At work from the first moment somebody looks.
  for (let n = 0; !stage.over(); n++) {
    const job = jobs[n % jobs.length]!, files = stage.files.filter(f => f.startsWith(job.folder + '/')), file = (i: number) => files[(n + i) % files.length]!;
    await me.read(file(0));
    if (!n) await stage.wait(later); // not all in step
    await me.plan(job.plan, 0);
    if (job.first) await me.use(job.first[0], job.first[1], 5000);
    if (job.helper) {
      const who = { agent_id: `${id}-helper-${n}`, agent_type: job.helper };
      await me.say('SubagentStart', who);
      await Promise.all([(async () => { for (let i = 1; i < 4; i++) await me.read(file(i), who); })(), me.edit(file(0), 6)]);
      await me.say('SubagentStop', who);
    } else await me.read(file(1));
    await me.plan(job.plan, 1);
    for (let i = 0; i < 3; i++) await me.edit(file(i), 4 + (n + i * 5) % 9);
    await me.plan(job.plan, 2);
    const test = { command: `npm test -- ${job.folder}` };
    if (job.fails) { await me.use('Bash', test, 5000, { fails: true }); await me.edit(file(1), 2); }
    await me.use('Bash', test, 5000);
    await me.plan(job.plan, 3);
    await me.say('Stop');
    await stage.wait(14e3);
  }
}

async function builds(stage: Stage): Promise<void> {
  await stage.seen();
  await stage.wait(9000); // the city is drawn, and looked at
  const me = new Session(stage, 'demo-tower'), plan = ['See how payments work', 'Write the gift cards', 'Test and push them'];
  await me.say('SessionStart');
  await stage.wait(2500);
  await me.read(stage.files.find(f => f.startsWith('src/payments/'))!);
  await me.plan(plan, 1);
  for (const name of FLOORS) {
    if (stage.over()) return;
    const file = `${TOWER}/${name}`, text = '// Corner Shop, an invented project\n';
    stage.write(file, text);
    await me.use('Write', { file_path: stage.at(file), content: text.repeat(12) }, 4500);
  }
  for (let n = 0; !stage.over(); n++) {
    for (let i = 0; i < 4; i++) await me.edit(`${TOWER}/${FLOORS[(n + i) % 3]}`, 3 + i * 2);
    await me.plan(plan, 2);
    await me.use('Bash', { command: 'npm test -- src/giftcards' }, 5000);
    await me.edit(`${TOWER}/${FLOORS[n % 3]}`, 2); // it asks at the tower: "Go there" shows that one
    await me.use('Bash', { command: 'git push origin gift-cards' }, 2500, { ask: 20e3 });
    await me.plan(plan, 3);
    await me.say('Stop');
    await stage.wait(25e3);
  }
}
