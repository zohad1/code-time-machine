export interface Example {
  /** Name of the file in `examples/`, and of its recording in `public/examples/`. */
  id: string;
  /** The question a reader can answer by moving through the steps. */
  title: string;
}

/** The first one is shown when the page opens. */
export const EXAMPLES: [Example, ...Example[]] = [
  { id: 'quicksort', title: 'How does quicksort put things in order?' },
  { id: 'shared-list', title: 'Why did both lists change?' },
  { id: 'default-argument', title: 'Why does Sara have apples?' },
  { id: 'fibonacci', title: 'What does recursion look like?' },
  { id: 'binary-search', title: 'How can a search skip most of the list?' },
  { id: 'linked-list', title: 'How do you turn a train around?' },
  { id: 'find-the-bug', title: 'Which student breaks the average?' },
  { id: 'generator', title: 'How can a function pause?' },
];
