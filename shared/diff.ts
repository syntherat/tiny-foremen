// Diff stats for the "diff pop": how many lines an edit added and removed.
//
// We only see the tool call's input, not the file on disk, so these numbers
// come from the text Claude Code sends to its edit tools. They are a good
// guess at the size of a change, not an exact git diff.

export type DiffStat = { added: number; removed: number };

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// Split text into lines. '' is no lines, and a trailing newline ends the last
// line rather than starting a new empty one.
function lines(text: string): string[] {
  if (text === '') return [];
  const parts = text.split('\n');
  if (parts[parts.length - 1] === '') parts.pop();
  return parts;
}

// Count changed lines between two snippets. Edit snippets usually carry a few
// untouched lines around the real change (so the match is unique), so drop
// the lines both sides share at the start and at the end before counting.
function changedLines(oldText: string, newText: string): DiffStat {
  const before = lines(oldText);
  const after = lines(newText);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }
  return { added: after.length - start - end, removed: before.length - start - end };
}

// One { old_string, new_string } pair, or undefined if either is missing.
function editPair(input: Record<string, unknown>): DiffStat | undefined {
  const oldText = str(input.old_string);
  const newText = str(input.new_string);
  if (oldText === undefined || newText === undefined) return undefined;
  return changedLines(oldText, newText);
}

export function diffStat(tool: string, input: Record<string, unknown>): DiffStat | undefined {
  switch (tool) {
    case 'Edit':
      // With replace_all the change may land many times, but the input does
      // not say how many, so we count it once.
      return editPair(input);
    case 'MultiEdit': {
      // An older tool: several Edit pairs applied to one file in turn.
      if (!Array.isArray(input.edits)) return undefined;
      const total: DiffStat = { added: 0, removed: 0 };
      for (const edit of input.edits) {
        if (typeof edit !== 'object' || edit === null) return undefined;
        const stat = editPair(edit as Record<string, unknown>);
        if (!stat) return undefined;
        total.added += stat.added;
        total.removed += stat.removed;
      }
      return total;
    }
    case 'Write': {
      // Write replaces the whole file, and we never see what was there before,
      // so all we can say is how many lines it now holds.
      const content = str(input.content);
      return content === undefined ? undefined : { added: lines(content).length, removed: 0 };
    }
    case 'NotebookEdit': {
      // Deleting a cell sends no source, and we don't know the old cell's size.
      if (input.edit_mode === 'delete') return undefined;
      const source = str(input.new_source);
      return source === undefined ? undefined : { added: lines(source).length, removed: 0 };
    }
    default:
      return undefined;
  }
}
