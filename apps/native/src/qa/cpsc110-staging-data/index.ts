import chapters from './chapters.json' with { type: 'json' };
import exams2024W1 from './2024w1.json' with { type: 'json' };
import midterm1Early from './midterm-1-2020-2021.json' with { type: 'json' };
import midterm1Late from './midterm-1-2022-2024.json' with { type: 'json' };
import midterm2Early from './midterm-2-2020-2021.json' with { type: 'json' };
import midterm2Year2022 from './midterm-2-2022.json' with { type: 'json' };
import midterm2Late from './midterm-2-2023-2024.json' with { type: 'json' };
import finalsEarly from './finals-2020-2022.json' with { type: 'json' };
import finalsLate from './finals-2023-2024.json' with { type: 'json' };

// The two 2024W1 exams precede the question sets organized by exam type in the staging export.
export { chapters };
export const problems = [
  ...exams2024W1,
  ...midterm1Early,
  ...midterm1Late,
  ...midterm2Early,
  ...midterm2Year2022,
  ...midterm2Late,
  ...finalsEarly,
  ...finalsLate,
];
