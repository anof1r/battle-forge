# Development Rules

## Language and encoding

- Write everything in English: code, comments, commit messages, documentation, and test names.
- Use ASCII characters only in this file and in new source code and tests. No non-ASCII symbols (no Cyrillic, typographic quotes, em dashes, emoji, or arrows).
- Exception: user-facing translation files (for example `public/i18n/ru.json`) and the Russian README section may contain non-ASCII text, because that is their purpose.

## TDD

Develop code using Test-Driven Development:

1. **Red** - write a failing test that describes the behavior (or reproduces the bug) and confirm it fails for the expected reason.
2. **Green** - write the minimal code that makes the test pass.
3. **Refactor** - improve the code while the tests stay green.

Rules:
- New features and bug fixes do not start without a test.
- Tests live next to the code (`*.spec.ts`): Vitest for the client and Vitest in `server/` for the server.
- Before finishing a task run `npm run typecheck`, `npx vitest run`, and `npm run build`; for the server run the tests and `tsc --noEmit` in `server/`.
- Exception: documentation-only, style-only, and configuration-only changes without logic.

## Test structure (AAA)

Every test follows Arrange, Act, Assert:

1. **Arrange** - set up inputs, mocks, and the system under test.
2. **Act** - perform exactly one action under test.
3. **Assert** - verify the outcome.

Separate the three phases with blank lines, and add `// Arrange`, `// Act`, `// Assert` comments when a test is longer than a few lines. Keep one behavior per test.
