import './fonts.ts';
import '@trip-planner/theme/styles.css';
import './landing.css';
import { themeCss } from '@trip-planner/theme';

const style = document.createElement('style');
style.textContent = themeCss('rose', 'mountains');
document.head.appendChild(style);
