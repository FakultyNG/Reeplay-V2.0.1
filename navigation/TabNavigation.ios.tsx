/**
 * The experimental native bottom-tabs renderer expects BottomTabs exports that
 * are not present in the installed react-native-screens build. Reuse the stable
 * JS navigator on iOS so authenticated and guest Home routes cannot render an
 * undefined native component.
 */
export {default} from './TabNavigation.android';
export type {BottomNavigator, TabNavParams} from './tabShared';
