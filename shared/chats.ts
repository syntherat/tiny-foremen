// What the server tells the page about Claude Code's conversations in a project (docs/chats.md).

export type ChatRow = {
  id: string; //    the session's
  title: string;
  at: number; //    ms: when something was last said in it
  asks: number; //  how often the user said something
  hit?: { text: string; from: number; to: number }; // where the search found it: some words, and which of them
  gone?: true; //   the folder it ran in is no longer there: it can only be read
};
export type ChatList = {
  chats: ChatRow[];
  more: number; //     found, but not sent
  others?: number; //  how many belong to another account, and are left out or marked; none: accounts can't be told apart here
};

// you: what the user said. claude: what it answered. did: a step it took, in a line.
export type ChatItem = { who: 'you' | 'claude' | 'did'; text: string; at: number };
export type ChatPart = { title: string; items: ChatItem[]; from: number; gone?: true }; // from: the number of the first; 0: nothing before it
