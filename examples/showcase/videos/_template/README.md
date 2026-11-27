# Video template

The starting point of `inkframe new <slug>` (this file is not copied).

- `script.json`: the narration. One scene per chapter, one beat per sentence and per picture.
- `shots/index.tsx`: one `SceneDef` per scene id, one shot per beat, each preceded by a comment
  `// <beat index> <what we see>` (the docs and the design check read it).

A project may keep its own template in `<videos>/_template`; it wins over this one.
