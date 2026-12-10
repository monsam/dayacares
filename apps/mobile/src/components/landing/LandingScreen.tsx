import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { createElement, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useTheme } from "../../theme/ThemeContext";
import { fontFamily, type } from "../../theme/tokens";

const logo = require("../../../assets/logo.png");
const hero = require("../../../assets/hero.png");

type IconName = ComponentProps<typeof Ionicons>["name"];
const useNative = Platform.OS !== "web";

// ---------------------------------------------------------------------------
// EDIT HERE: background story / "About us" text.
// Keep sentences short: this audience reads best in plain, large text.
// ---------------------------------------------------------------------------
const ABOUT_TEXT =
  "Daya Cares has supported families in Durgapur since [year] with home visits, " +
  "emergency response, and welfare calls for elderly members of our community. " +
  "Our Care Givers visit regularly so your loved ones are never far from help.";

// ---------------------------------------------------------------------------
// EDIT HERE: the sliding strip of icons. Add or remove items freely.
// ---------------------------------------------------------------------------
const SLIDER_ITEMS: { icon: IconName; tint: string; label: string }[] = [
  { icon: "alert-circle-outline", tint: "#E53935", label: "Emergency SOS" },
  { icon: "calendar-outline", tint: "#0057B8", label: "Home visits" },
  { icon: "flask-outline", tint: "#0057B8", label: "Visit results" },
  { icon: "call-outline", tint: "#2E9E6B", label: "Welfare calls" },
  { icon: "people-outline", tint: "#7B3FA0", label: "Care Family alerts" },
  { icon: "notifications-outline", tint: "#D97706", label: "Instant updates" },
];

// ---------------------------------------------------------------------------
// EDIT HERE: the highlight cards. Add or remove objects freely; the layout
// reflows automatically.
// ---------------------------------------------------------------------------
const HIGHLIGHTS: { icon: IconName; tint: string; title: string; body: string }[] = [
  {
    icon: "alert-circle-outline",
    tint: "#E53935",
    title: "Emergency SOS",
    body: "With just one tap, instantly notify our care team and your loved ones so help is always within reach.",
  },
  {
    icon: "calendar-outline",
    tint: "#0057B8",
    title: "Home visits",
    body: "regular, personal visit to the members, to our daya members, monitoring and data collection.",
  },
  {
    icon: "call-outline",
    tint: "#2E9E6B",
    title: "Welfare calls",
    body: "Regular check-in calls connects you with your family giving extra peace of mind.",
  },
];

// ---------------------------------------------------------------------------
// EDIT HERE: contact details shown in the footer.
// ---------------------------------------------------------------------------
const CONTACT = {
  phone: "0343 240 0000",
  address: "Durgapur Care Centre, [full address here]",
  email: "hello@dayacares.example",
};

// ---------------------------------------------------------------------------
// Hover button: lifts, darkens, and the arrow slides right on hover or
// keyboard focus. On phones (no hover) it simply behaves as a normal button.
// ---------------------------------------------------------------------------
function HoverButton({
  label,
  onPress,
  variant = "primary",
  compact,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const hover = useRef(new Animated.Value(0)).current;
  const [active, setActive] = useState(false);

  const setHover = (on: boolean) => {
    setActive(on);
    Animated.spring(hover, {
      toValue: on ? 1 : 0,
      useNativeDriver: useNative,
      speed: 22,
      bounciness: 6,
    }).start();
  };

  const lift = hover.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
  const grow = hover.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] });
  const arrowX = hover.interpolate({ inputRange: [0, 1], outputRange: [0, 8] });

  const primary = variant === "primary";
  const background = primary
    ? active ? colors.blueHover : colors.blue
    : active ? colors.blueSoft : colors.white;
  const textColor = primary ? colors.white : colors.blue;

  return (
    <Animated.View style={{ alignSelf: "stretch", transform: [{ translateY: lift }, { scale: grow }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        style={({ pressed }) => [
          styles.btn,
          compact && styles.btnCompact,
          { backgroundColor: background, borderColor: colors.blue, opacity: pressed ? 0.86 : 1 },
          active && styles.lifted,
        ]}
      >
        <Text style={[styles.btnLabel, compact && styles.btnLabelCompact, { color: textColor }]}>
          {label}
        </Text>
        {compact ? null : (
          <Animated.View style={{ transform: [{ translateX: arrowX }] }}>
            <Ionicons name="arrow-forward" size={22} color={textColor} />
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Hover card: rises slightly and gets a blue outline and soft shadow.
// ---------------------------------------------------------------------------
function HoverCard({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const hover = useRef(new Animated.Value(0)).current;
  const [active, setActive] = useState(false);

  const setHover = (on: boolean) => {
    setActive(on);
    Animated.timing(hover, { toValue: on ? 1 : 0, duration: 160, useNativeDriver: useNative }).start();
  };
  const lift = hover.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <Pressable
      accessible={false}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={styles.cardWrap}
    >
      <Animated.View
        style={[
          styles.card,
          { borderColor: active ? colors.blue : colors.line, transform: [{ translateY: lift }] },
          active && styles.lifted,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Sliding strip. On the web it scrolls slowly and endlessly, pauses while the
// mouse is over it, and stops for people who turned on "reduce motion".
// On phones/tablets apps (non-web) it is a plain swipeable row.
// ---------------------------------------------------------------------------
const MARQUEE_CSS = `
@keyframes daya-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.daya-marquee { overflow: hidden; width: 100%; }
.daya-marquee-track { display: flex; width: max-content; animation: daya-marquee 40s linear infinite; }
.daya-marquee:hover .daya-marquee-track,
.daya-marquee:focus-within .daya-marquee-track { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) {
  .daya-marquee { overflow-x: auto; }
  .daya-marquee-track { animation: none; }
}`;

function SliderChip({ icon, tint, label }: { icon: IconName; tint: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { borderColor: colors.line }]}>
      <View style={[styles.chipIcon, { backgroundColor: `${tint}1A` }]}>
        <Ionicons name={icon} size={24} color={tint} />
      </View>
      <Text style={[styles.chipLabel, { color: colors.ink }]}>{label}</Text>
    </View>
  );
}

function IconSlider() {
  const chips = SLIDER_ITEMS.map((item) => <SliderChip key={item.label} {...item} />);

  if (Platform.OS !== "web") {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sliderNative}>
        {chips}
      </ScrollView>
    );
  }

  const copy = (hidden: boolean) =>
    createElement(
      "div",
      { style: { display: "flex" }, "aria-hidden": hidden ? true : undefined },
      SLIDER_ITEMS.map((item) => <SliderChip key={item.label} {...item} />),
    );

  return createElement(
    "div",
    { className: "daya-marquee", role: "group", "aria-label": "What Daya Cares offers" },
    createElement("style", null, MARQUEE_CSS),
    createElement("div", { className: "daya-marquee-track" }, copy(false), copy(true)),
  );
}

export function LandingScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const narrowBar = width < 480;

  // Gentle one-time fade and rise on load. No looping, so the page feels calm and fast.
  const fade = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 450, useNativeDriver: useNative }),
      Animated.timing(rise, { toValue: 0, duration: 450, useNativeDriver: useNative }),
    ]).start();
  }, [fade, rise]);

  const goToLogin = () => router.push("/login");
  const goToInterested = () => router.push("/interested");

  return (
    <ScrollView style={{ backgroundColor: colors.paper }} contentContainerStyle={styles.scrollContent}>
      <Animated.View style={{ opacity: fade, transform: [{ translateY: rise }] }}>
        {/* Top bar: logo + Interested and Sign in shortcuts, visible without scrolling */}
        <View style={styles.topBar}>
          <Image
            source={logo}
            style={[styles.logo, narrowBar && { width: 96, height: 33 }]}
            resizeMode="contain"
          />
          <View style={styles.topBarActions}>
            <View style={{ width: narrowBar ? 108 : 124 }}>
              <HoverButton label="Interested" onPress={goToInterested} variant="secondary" compact />
            </View>
            <View style={{ width: narrowBar ? 84 : 100 }}>
              <HoverButton label="Sign in" onPress={goToLogin} compact />
            </View>
          </View>
        </View>

        {/* Hero */}
        <View style={[styles.hero, isWide && styles.heroWide]}>
          <View style={[styles.heroText, isWide && styles.heroTextWide]}>
            <Text style={[styles.title, { color: colors.navy }]}>Caring beyond emergencies</Text>
            <Text style={[styles.lead, { color: colors.inkMuted }]}>
              Daya Cares keeps families connected to the people who look after their elderly loved
              ones: visits, vitals, and help, all in one place.
            </Text>
            <View style={styles.ctaRow}>
              <HoverButton label="Sign in to your account" onPress={goToLogin} />
            </View>
          </View>
          <Image
            source={hero}
            style={[styles.heroImage, isWide ? styles.heroImageWide : styles.heroImageNarrow]}
            resizeMode="contain"
            accessibilityLabel="An elderly couple using the Daya Cares app together"
          />
        </View>

        {/* Sliding icon strip */}
        <View style={styles.sliderWrap}>
          <IconSlider />
        </View>

        {/* Highlights */}
        <View style={[styles.highlights, isWide && styles.highlightsWide]}>
          {HIGHLIGHTS.map((item) => (
            <HoverCard key={item.title}>
              <View style={[styles.iconWrap, { backgroundColor: `${item.tint}1A` }]}>
                <Ionicons name={item.icon} size={26} color={item.tint} />
              </View>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>{item.title}</Text>
              <Text style={[styles.cardBody, { color: colors.inkMuted }]}>{item.body}</Text>
            </HoverCard>
          ))}
        </View>

        {/* About / background story */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.navy }]}>About Daya Cares</Text>
          <Text style={[styles.sectionBody, { color: colors.inkMuted }]}>{ABOUT_TEXT}</Text>
        </View>

        {/* Contact / footer */}
        <View style={[styles.footer, { borderTopColor: colors.line }]}>
          <Text style={[styles.footerTitle, { color: colors.navy }]}>Contact us</Text>
          <Text style={[styles.footerLine, { color: colors.ink }]}>📞 {CONTACT.phone}</Text>
          <Text style={[styles.footerLine, { color: colors.ink }]}>✉️ {CONTACT.email}</Text>
          <Text style={[styles.footerLine, { color: colors.ink }]}>📍 {CONTACT.address}</Text>
          <View style={styles.footerCta}>
            <HoverButton label="Sign in" onPress={goToLogin} variant="secondary" compact />
          </View>
        </View>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, paddingBottom: 48 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 12,
  },
  logo: { width: 140, height: 48 },
  topBarActions: { flexDirection: "row", alignItems: "center", gap: 10 },

  hero: { paddingHorizontal: 24, paddingVertical: 24 },
  heroWide: { flexDirection: "row", alignItems: "center", gap: 32, paddingVertical: 48 },
  heroText: { gap: 16 },
  heroTextWide: { flex: 1, minWidth: 0 },
  title: { fontFamily, fontSize: type.display, fontWeight: "700", lineHeight: 42 },
  lead: { fontFamily, fontSize: type.body, lineHeight: 26 },
  ctaRow: { maxWidth: 340, marginTop: 8 },
  heroImage: { marginTop: 24 },
  heroImageNarrow: { width: "100%", height: 220 },
  heroImageWide: { flex: 1, minWidth: 0, height: 320, marginTop: 0 },

  sliderWrap: { marginTop: 8, paddingVertical: 12 },
  sliderNative: { paddingHorizontal: 24 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 22,
    marginRight: 16,
  },
  chipIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  chipLabel: { fontFamily, fontSize: type.body, fontWeight: "600" },

  highlights: { paddingHorizontal: 24, gap: 16, marginTop: 16 },
  highlightsWide: { flexDirection: "row" },
  cardWrap: { flex: 1 },
  card: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 20,
    backgroundColor: "#FFFFFF",
    gap: 8,
  },
  iconWrap: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily, fontSize: 20, fontWeight: "700" },
  cardBody: { fontFamily, fontSize: type.body, lineHeight: 24 },

  section: { paddingHorizontal: 24, marginTop: 40, gap: 12, maxWidth: 760 },
  sectionTitle: { fontFamily, fontSize: 24, fontWeight: "700" },
  sectionBody: { fontFamily, fontSize: type.body, lineHeight: 26 },

  footer: { marginTop: 40, paddingHorizontal: 24, paddingTop: 24, borderTopWidth: 1, gap: 8 },
  footerTitle: { fontFamily, fontSize: 20, fontWeight: "700" },
  footerLine: { fontFamily, fontSize: type.body },
  footerCta: { width: 160, marginTop: 16 },

  btn: {
    minHeight: 56,
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 20,
  },
  btnCompact: { minHeight: 44, paddingHorizontal: 14 },
  btnLabel: { fontFamily, fontSize: 20, fontWeight: "600" },
  btnLabelCompact: { fontSize: 16 },
  lifted: {
    shadowColor: "#0A2540",
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
});
