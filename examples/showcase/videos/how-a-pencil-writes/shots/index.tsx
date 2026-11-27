// The shots of the showcase video, one file per scene: shots/<scene>.tsx belongs to that scene only,
// so editing it re-renders that scene alone (the render's segment cache). This file and kit.tsx are
// shared by every scene.
import type {SceneDef} from 'inkframe/types';
import {ANSWER} from './answer';
import {CORE} from './core';
import {MARK} from './mark';
import {PAPER} from './paper';

export const SCENES: Record<string, SceneDef> = {mark: MARK, core: CORE, paper: PAPER, answer: ANSWER};
