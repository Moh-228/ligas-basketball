// The palette in use. Dark unless a screen provides another one (sun mode).
import { createContext, useContext } from 'react';
import { dark, type Palette } from '@/theme';

export const ThemeContext = createContext<Palette>(dark);

export const useColors = () => useContext(ThemeContext);
