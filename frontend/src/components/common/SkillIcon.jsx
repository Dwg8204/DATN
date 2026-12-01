import { SKILLS } from '../../constants/skills';
export default function SkillIcon({component,size=18}){const skill=SKILLS[component];if(!skill)return null;const Icon=skill.icon;return <Icon aria-hidden="true" size={size} color={skill.color}/>}
