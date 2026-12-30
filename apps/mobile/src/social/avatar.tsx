import { useI18n } from "@moviemo/i18n/client";
import { memo, useState, type ComponentProps } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { findAchievement, type AchievementDefinition } from "@moviemo/domain";
import { useAppearance } from "../appearance";
import { avatarDesign } from "./avatar-design";
import { useAvatarMotion } from "./use-avatar-motion";

type SymbolName = NonNullable<NonNullable<AchievementDefinition["ornament"]>["symbol"]>;
type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

// 웹과 같은 칭호별 심볼을 앱에 포함된 아이콘으로 표시한다.
const symbols: Record<SymbolName, IconName> = {
  Eye: "eye-outline", Moon: "moon-waning-crescent", Flame: "fire", Ghost: "ghost-outline",
  Skull: "skull-outline", Crown: "crown-outline", Smile: "emoticon-happy-outline", Laugh: "emoticon-lol-outline",
  PartyPopper: "party-popper", Sparkles: "creation", Drama: "drama-masks", Star: "star-outline",
  Orbit: "orbit", Rocket: "rocket-outline", Telescope: "telescope", Atom: "atom",
  Zap: "lightning-bolt-outline", Swords: "sword-cross", Shield: "shield-outline", Heart: "heart-outline",
  HeartHandshake: "hand-heart-outline", Flower2: "flower-outline", WandSparkles: "magic-staff",
  Palette: "palette-outline", Feather: "feather", BookOpen: "book-open-outline", Clapperboard: "movie-outline",
  Search: "magnify", Fingerprint: "fingerprint", KeyRound: "key-outline", Compass: "compass-outline",
  Map: "map-outline", Mountain: "image-filter-hdr", Globe: "earth", Camera: "camera-outline",
  Mic: "microphone-outline", House: "home-outline", Armchair: "sofa-outline", Gem: "diamond-stone",
  Film: "filmstrip", Ticket: "ticket-outline", CalendarDays: "calendar-month-outline", PenLine: "pencil-outline",
  RotateCcw: "backup-restore", Trophy: "trophy-outline",
};

interface AvatarProps {
  uri?: string | null;
  name: string;
  size?: number;
  titleId?: string | null;
  animate?: boolean;
  showGlow?: boolean;
}

type Design = ReturnType<typeof avatarDesign>;
type Motion = ReturnType<typeof useAvatarMotion>;
type PortraitProps = Pick<AvatarProps, "name" | "uri" | "showGlow"> & {
  size: number;
  title?: AchievementDefinition;
  design?: Design;
  motion?: Motion;
};

const rayAngles = ["18deg", "48deg", "78deg", "108deg", "138deg", "168deg"] as const;

function MetalAura({ size, design, motion }: { size: number; design: Design; motion?: Motion }) {
  if (!design.finish) return null;
  const { glow, highlight } = design.finish;
  const diameter = size * (design.isLarge ? 1.96 : 1.7);
  const offset = (size - diameter) / 2;
  const halo = `radial-gradient(circle, ${highlight}00 27%, ${highlight}bf 36%, ${glow}73 44%, ${glow}26 56%, ${glow}00 72%)`;
  // 한 줄의 양 끝에 빛을 주어 여섯 줄로 열두 방향의 빛살을 만든다.
  const ray = `linear-gradient(180deg, ${glow}00, ${highlight}cf 21%, ${glow}99 50%, ${highlight}cf 79%, ${glow}00)`;
  return (
    <Animated.View style={[styles.center, {
      position: "absolute", top: offset, left: offset, width: diameter, height: diameter,
      backgroundImage: halo, borderRadius: diameter / 2, opacity: design.isLarge ? 0.9 : 0.65,
    }, motion?.aura]}>
      {rayAngles.map(rotate => (
        <View key={rotate} style={{
          position: "absolute", width: Math.max(2, size * 0.058), height: diameter,
          transform: [{ rotate }], backgroundImage: ray, opacity: 0.52,
        }} />
      ))}
    </Animated.View>
  );
}

function Frame({ size, design }: { size: number; design: Design }) {
  const { frame, accent, finish, hasLaurel } = design;
  if (frame === "simple") return null;
  if (hasLaurel) {
    return (
      <>
        {[-1, 1].map(direction => (
          <View key={direction} style={[StyleSheet.absoluteFill, { transform: [{ scaleX: direction }] }]}>
            <View style={[styles.branch, { borderLeftColor: accent, borderRadius: size }]} />
            {[-1, 0, 1].map(position => (
              <View key={position} style={{
                position: "absolute", width: size * 0.11, height: size * 0.2, backgroundColor: accent,
                left: size * (position === 0 ? -0.13 : -0.08), top: size * (0.43 + position * 0.21),
                borderTopLeftRadius: size, borderBottomRightRadius: size,
                transform: [{ rotate: `${-32 - position * 25}deg` }],
              }} />
            ))}
          </View>
        ))}
      </>
    );
  }
  const diamond = frame === "diamond";
  const inset = diamond ? -size * 0.045 : -4;
  return (
    <View style={{
      position: "absolute", inset, borderWidth: 2, borderColor: finish?.rim ?? accent,
      borderRadius: diamond ? size * 0.25 : size, borderStyle: frame === "dashed" ? "dashed" : "solid",
      transform: [{ rotate: diamond ? "45deg" : "0deg" }],
    }} />
  );
}

function Badge({ title, design, motion }: { title: AchievementDefinition; design: Design; motion?: Motion }) {
  const { badgeSize, badgeInk, badgeColor, badgeBorder, rotation, frame, finish, isLarge, isCalendar } = design;
  const symbol = title.ornament?.symbol;
  const isRounded = frame === "simple" || frame === "dashed";
  const upperRadius = isRounded ? badgeSize / 2 : frame === "diamond" ? 5 : 7;
  const lowerRadius = frame === "dashed" || frame === "diamond" ? 5 : badgeSize * 0.45;
  return (
    <Animated.View style={[styles.center, styles.badge, {
      right: isLarge ? -10 : -5, bottom: isLarge ? 0 : -3,
      borderColor: badgeBorder, borderWidth: isLarge ? 3 : 2,
      borderTopLeftRadius: upperRadius, borderTopRightRadius: upperRadius,
      borderBottomLeftRadius: title.effect === "laugh" ? 2 : lowerRadius,
      borderBottomRightRadius: lowerRadius,
      minWidth: badgeSize, height: badgeSize, backgroundColor: badgeColor, backgroundImage: finish?.badge,
    }, isCalendar && { borderTopWidth: isLarge ? 6 : 4 }, motion?.badge ?? { transform: [{ rotate: rotation + "deg" }] }]}>
      {symbol ? (
        <MaterialCommunityIcons name={symbols[symbol]} size={isLarge ? 21 : 12} color={badgeInk} />
      ) : (
        <Text allowFontScaling={false} style={[styles.mark, { fontSize: design.markSize, color: badgeInk }]}>{title.mark}</Text>
      )}
    </Animated.View>
  );
}

function Decorations({ title, design, size, motion, showGlow }: {
  title: AchievementDefinition;
  design: Design;
  size: number;
  motion?: Motion;
  showGlow: boolean;
}) {
  const { isLarge, finish, accent, echoColor } = design;
  const echoSize = isLarge ? 17 : 10;
  const echoSymbol = title.ornament?.echo;
  const side = title.effect === "stars" ? { left: -8 } : { right: isLarge ? -7 : -4 };
  return (
    <>
      <Badge title={title} design={design} motion={motion} />
      {design.isRoyal && (
        <View style={[styles.crown, { top: -size * 0.2 }]}>
          <MaterialCommunityIcons name="crown-outline" color={accent} size={isLarge ? 24 : 14} />
        </View>
      )}
      <Animated.View style={[styles.echo, side, motion?.echo]}>
        {echoSymbol
          ? <MaterialCommunityIcons name={symbols[echoSymbol]} size={echoSize} color={echoColor} />
          : <Text allowFontScaling={false} style={[styles.mark, { fontSize: echoSize, color: echoColor }]}>{design.echo}</Text>}
      </Animated.View>
      {showGlow && finish && (
        <Animated.View style={[styles.glint, { left: isLarge ? -11 : -6 }, motion?.glint]}>
          <Text allowFontScaling={false} style={[styles.star, {
            fontSize: isLarge ? 23 : 13, color: finish.highlight, textShadowColor: finish.glow,
          }]}>✦</Text>
        </Animated.View>
      )}
    </>
  );
}

function Portrait({ name, uri, title, design, size, motion, showGlow = true }: PortraitProps) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const [failedUri, setFailedUri] = useState<string>();
  const circle = { width: size, height: size, borderRadius: size / 2 };
  const finish = design?.finish;
  const placeholder = title
    ? <MaterialCommunityIcons name="account-outline" size={size / 2} color={colors.accentText} />
    : <Text style={{ fontSize: size * 0.4, color: colors.accentText }}>{Array.from(name)[0]}</Text>;
  return (
    <View accessible accessibilityRole="image" pointerEvents="none"
      accessibilityLabel={title ? t("{name}의 프로필 · {title}", { name, title: t(title.title) }) : name} style={circle}>
      {showGlow && design && <MetalAura size={size} design={design} motion={motion} />}
      {design && <Frame size={size} design={design} />}
      <View style={[circle, design && {
        padding: finish ? 3 : 2, backgroundColor: design.accent, backgroundImage: finish?.ring,
        boxShadow: finish && showGlow
          ? `0 0 0 1px ${finish.rim}, 0 0 0 2px ${finish.outline}, 0 0 9px ${finish.glow}aa`
          : "0 0 0 2px #ffffff",
      }]}>
        <View style={[styles.center, styles.photo, { borderRadius: size / 2, backgroundColor: colors.tint }]}>
          {uri && uri !== failedUri
            ? <Image source={{ uri }} style={StyleSheet.absoluteFill} onError={() => setFailedUri(uri)} />
            : placeholder}
        </View>
      </View>
      {design && title && <Decorations title={title} design={design} size={size} motion={motion} showGlow={showGlow} />}
    </View>
  );
}

function MovingPortrait(props: PortraitProps & { design: Design }) {
  const motion = useAvatarMotion(!!props.design.finish, props.design.rotation);
  return <Portrait {...props} motion={motion} />;
}

export const Avatar = memo(function Avatar({ uri, name, size = 46, titleId, animate = true, showGlow }: AvatarProps) {
  if (titleId === undefined) return <Portrait name={name} uri={uri} size={size} />;
  const title = findAchievement(titleId);
  const design = avatarDesign(title, size);
  const props = { name, uri, size, title, design, showGlow };
  // 수집 목록의 정적 미리보기는 애니메이션이나 포커스 리스너를 만들지 않는다.
  return animate ? <MovingPortrait key={title.id} {...props} /> : <Portrait {...props} />;
});

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  photo: { flex: 1, overflow: "hidden" },
  branch: { position: "absolute", left: "-9%", top: "5%", height: "96%", width: "116%", borderLeftWidth: 2 },
  badge: { position: "absolute", paddingHorizontal: 2 },
  mark: { fontWeight: "800" },
  crown: { position: "absolute", alignSelf: "center", paddingHorizontal: 1, borderRadius: 5, backgroundColor: "#ffffff" },
  echo: { position: "absolute", top: -5 },
  glint: { position: "absolute", bottom: 0 },
  star: { textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
});
