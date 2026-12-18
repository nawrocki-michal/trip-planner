import './fonts.ts';
import '@trip-planner/theme/styles.css';
import './landing.css';
import { adoptCss } from '@trip-planner/dom';
import { themeCss } from '@trip-planner/theme';

adoptCss(themeCss('rose', 'mountains'));
