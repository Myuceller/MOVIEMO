import { ChevronLeft } from "lucide-react";
import styles from "./back-icon.module.css";

/** The arrow in front of every "back to the previous screen" button, so they all look the same. */
export function BackIcon() {
  return <ChevronLeft className={styles.icon} size={30} strokeWidth={2.2} aria-hidden="true" />;
}
