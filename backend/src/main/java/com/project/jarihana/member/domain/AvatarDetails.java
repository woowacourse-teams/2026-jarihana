package com.project.jarihana.member.domain;

import com.project.jarihana.common.exception.BusinessException;
import com.project.jarihana.common.exception.ErrorCode;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

final class AvatarDetails {
    private static final int MAX_BRUSH_POINTS = 2_048;
    private static final Set<String> BOB_STYLES = Set.of("roundedPageboy", "softPageboy", "aLineBob");
    private static final Set<String> BOB_CONTROLS = Set.of("hemCurl", "bobLength", "lowerVolume", "jawWrap");
    private static final Set<String> ACCENT_ITEMS = Set.of(
            "rod", "wing-pair", "spade-pin", "lightning-pin", "flower-pin", "bow-pin", "round-pin");

    private static final Rule HEX = pattern("#[0-9a-fA-F]{6}");
    private static final Rule LABEL = pattern("[가-힣A-Za-z0-9 .-]{1,12}");
    private static final Rule PERCENT = number(0, 1);
    private static final Rule SIDE = choices("left", "right");
    private static final Rule ANCHOR = choices(
            "head", "hairLeft", "hairCenter", "hairRight", "back", "chest", "leftHand", "rightHand", "ground", "groundSide");
    private static final Rule COLORS = object(field(HEX,
            "skin", "hands", "feet", "hair", "top", "bottom", "sleeves", "shoes", "hat", "bag",
            "bagStrap", "bagTrim", "bagMetal", "bagLeaf", "hatBrim", "shoeSole", "shoeLaces", "glassesFrame", "glassesLens",
            "hairLeftPanel", "hairMidLeft", "hairMidRight", "hairRightPanel", "hairBand", "hairInnerLeft", "hairInnerRight",
            "hairFront", "hairSide", "hairBack", "hairCrown", "hairTie"));
    private static final Rule HAIR_DESIGN = object(field(PERCENT,
            "arc", "sideBlend", "tipRoundness", "length", "hemCurl", "bobLength", "lowerVolume", "jawWrap"));
    private static final Rule STROKE = object(
            field(HEX, "color"),
            field(number(.002, .12), "width"),
            field(array(1, 240, array(2, 2, PERCENT)), "points"),
            field(AvatarDetails::readBoolean, "erase"));
    private static final Rule FACE = object(
            field(choices("fizz", "simple", "wink", "closed", "round", "stern", "browed", "arched-brows", "soft-brows",
                    "swept-brows", "block-brows", "one-eye", "rings", "blank", "flag", "muzzle", "bear-muzzle"), "preset"),
            field(choices("front", "head"), "coverage"),
            field(PERCENT, "eyelid", "mouth", "underEyeShadow"),
            field(number(.6, 1.5), "eyeSize"),
            field(choices("auto", "none", "arched-brows", "soft-brows", "swept-brows", "block-brows", "browed", "stern"),
                    "browShape"),
            field(number(1, 1.8), "browThickness"),
            field(number(.65, 1.5), "browWidth"),
            field(number(.45, 1.6), "mouthWidth"),
            field(number(.4, 1.6), "mouthHeight"),
            field(number(.5, 2.3), "cheekSize"),
            field(HEX, "ink", "browColor", "pupilColor", "eyeRimColor", "mouthColor", "mouthFill", "cheekColor", "muzzleColor"),
            field(choices("auto", "none", "dots", "round-dots", "close-set", "vertical", "narrow", "arched", "chevron",
                    "bar", "loop", "bold", "glint", "uneven", "shaded", "shaded-solid", "vertical-rings", "open-rings",
                    "pupil-rings", "p-mark", "lash-arc", "slant-wink", "double-lash-arc", "lash-open", "double-lash-open",
                    "level-lidded", "soft-lidded", "fine-liner", "sharp-pupils", "horizontal-dots", "inward-squint",
                    "oval-lidded"), "eyeShape"),
            field(choices("auto", "none", "smile", "tilted-smile", "w", "v", "grin", "open", "outlined", "slant", "straight",
                    "frown", "dot", "crescent", "notch", "thick-slant", "broad-smile", "upturned-smile", "filled-v",
                    "cup-smile", "filled-crescent", "notched-smile", "loop-smile", "bold-frown", "corner-grin",
                    "tongue-corner"), "mouthShape"),
            field(choices("none", "dot", "tiny-dot", "angle", "curve", "long", "wedge"), "noseShape"),
            field(choices("auto", "none", "dots", "hatching", "blush-hatching"), "cheeks"),
            field(array(0, 80, STROKE), "strokes"));
    private static final Rule SCAR = object(
            field(choices("stitched", "slash"), "style"),
            field(SIDE, "side"),
            field(number(.4, 1.6), "size"),
            field(HEX, "color"));
    private static final Rule GARMENT_PRINT = object(
            field(choices("text", "chalkak", "rilog", "jersey"), "kind"),
            field(number(.5, 1.6), "size"),
            field(choices("left", "center", "right"), "position"),
            field(HEX, "color"),
            field(LABEL, "text", "playerName"),
            field(pattern("[0-9]{1,2}"), "number"));
    private static final Rule LEG_PATTERN = object(
            field(choices("loops", "diagonal", "reverse", "horizontal", "vertical"), "type"),
            field(HEX, "color"),
            field(choices("both", "left", "right"), "side"),
            field(number(2, 9), "count"),
            field(number(.08, .72), "width"));
    private static final Rule OUTFIT = object(
            field(GARMENT_PRINT, "print"),
            field(LEG_PATTERN, "legPattern"),
            field(choices("default", "tee", "shorts", "skirt", "dress", "coverall", "jacket"), "shape"),
            field(choices("a-line", "pleated"), "dressCut"),
            field(choices("short", "elbow", "long", "sleeveless"), "sleeveLength"),
            field(choices("short", "knee"), "shortsLength"),
            field(choices("lettering", "none", "loops", "center-marks", "double-breasted", "diagonal", "rising-diagonal",
                    "vertical", "horizontal", "plaid", "dots", "bib", "cardigan", "snow", "jersey7", "emblem", "collar",
                    "oval", "band", "lanyard", "focus-ring", "focus-spots", "patches", "zip-collar", "letter-badge",
                    "crew-neck"), "pattern"),
            field(choices("none", "zip", "open", "buttons"), "frontOpening"),
            field(choices("none", "crew", "v", "sweetheart", "pointed", "spread", "crossed", "tie"), "neckline"),
            field(choices("buckle", "sash"), "beltStyle"),
            field(choices("both", "left", "right"), "sleeveSide"),
            field(choices("upper-bands"), "sleeveLayout"),
            field(HEX, "patternColor", "accentColor", "cuffColor", "hemTrimColor", "liningColor", "pocketColor",
                    "sleeveInk", "beltColor", "trouserCuffColor", "neckInsetColor", "buttonColor", "collarColor",
                    "collarTrim", "openingColor"),
            field(number(.65, 1.85), "openingWidth"),
            field(number(.55, 1.6), "motifScale"),
            field(number(-.6, .6), "bandSlope"),
            field(number(.04, .24), "cuffWidth"),
            field(number(.8, 1.65), "hemLength"),
            field(PERCENT, "topGrain", "bottomGrain"),
            field(number(2, 12), "stripeCount"),
            field(number(.08, .75), "stripeWidth"),
            field(number(.55, 1.2), "necklineWidth"),
            field(number(.35, 1.4), "necklineDepth"),
            field(AvatarDetails::readButtonCount, "buttonCount"),
            field(AvatarDetails::readBoolean, "sleevePattern"),
            field(LABEL, "shirtText"),
            field(pattern("[A-Z0-9]"), "letter"));
    private static final Rule ITEM = object(
            field(pattern("[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}"), "id"),
            field(choices("crest", "tuft", "pointed-hat", "fan-rim", "bun", "cape", "flower", "sprout", "single-leaf",
                    "ear-pair", "button-ears", "bear-ears", "pointed-ears", "wide-hat", "ribbed-brim-hat", "straw-hat",
                    "rounded-cat-ears", "hammer", "sliding-player", "ball", "instrument", "rod", "charm", "lanyard-badge",
                    "lightning", "book", "toy-blaster", "swept-arcs", "wing-pair", "animal-staff", "spade-pin",
                    "lightning-pin", "flower-pin", "bow-pin", "round-pin"), "kind"),
            field(ANCHOR, "anchor"),
            field(HEX, "color", "accentColor"),
            field(number(.4, 1.8), "size", "length"),
            field(choices("none", "snow"), "motif"),
            field(choices("draped", "spread", "train"), "cut"),
            field(choices("crown", "cheeks"), "earPlacement"),
            field(choices("ribbed", "plain-cone"), "hatStyle"));
    private static final Rule DETAILS = object(
            field(COLORS, "colors"),
            field(object(field(PERCENT, "variation")), "bodyFinish"),
            field(value -> value.isNull() ? null : FACE.read(value), "face"),
            field(choices("auto", "left", "right", "both", "hidden"), "earExposure"),
            field(HAIR_DESIGN, "hairDesign"),
            field(SCAR, "scar"),
            field(OUTFIT, "outfit"),
            field(array(0, 10, ITEM), "items"));

    private AvatarDetails() {
    }

    static Map<String, Object> validate(JsonNode details, String hair) {
        if (details == null || details.isNull()) {
            return null;
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> validated = (Map<String, Object>) DETAILS.read(details);
        validateBrushPoints(details.path("face").path("strokes"));
        validateItems(details.path("items"));
        if (!BOB_STYLES.contains(hair)) {
            for (String control : BOB_CONTROLS) {
                JsonNode value = details.path("hairDesign").path(control);
                require(value.isMissingNode() || value.doubleValue() == 0);
            }
        }
        JsonNode print = details.path("outfit").path("print");
        require(print.isMissingNode() || print.has("kind"));
        return validated.isEmpty() ? null : validated;
    }

    private static void validateBrushPoints(JsonNode strokes) {
        int points = 0;
        for (JsonNode stroke : strokes) {
            require(stroke.has("points"));
            points += stroke.path("points").size();
        }
        require(points <= MAX_BRUSH_POINTS);
    }

    private static void validateItems(JsonNode items) {
        var ids = new HashSet<String>();
        var anchors = new HashSet<String>();
        for (JsonNode item : items) {
            require(item.has("id") && item.has("kind"));
            require(ids.add(item.path("id").asString()) && anchors.add(item.path("anchor").asString("chest")));
            String kind = item.path("kind").asString();
            require(!item.has("accentColor") || ACCENT_ITEMS.contains(kind));
            require(kind.equals("cape") || (item.path("cut").asString("draped").equals("draped")
                    && item.path("motif").asString("none").equals("none")));
            require(kind.equals("button-ears") || item.path("earPlacement").asString("crown").equals("crown"));
            require(kind.equals("pointed-hat") || item.path("hatStyle").asString("ribbed").equals("ribbed"));
        }
    }

    private static Rule object(Field... fields) {
        var rules = new HashMap<String, Rule>();
        for (Field field : fields) {
            for (String name : field.names()) {
                rules.put(name, field.rule());
            }
        }
        return value -> {
            require(value.isObject());
            var result = new LinkedHashMap<String, Object>();
            for (var property : value.properties()) {
                Rule rule = rules.get(property.getKey());
                require(rule != null);
                result.put(property.getKey(), rule.read(property.getValue()));
            }
            return Collections.unmodifiableMap(result);
        };
    }

    private static Field field(Rule rule, String... names) {
        return new Field(rule, names);
    }

    private static Rule array(int min, int max, Rule element) {
        return value -> {
            require(value.isArray() && value.size() >= min && value.size() <= max);
            var result = new ArrayList<>(value.size());
            for (JsonNode node : value) {
                result.add(element.read(node));
            }
            return Collections.unmodifiableList(result);
        };
    }

    private static Rule choices(String... choices) {
        Set<String> allowed = Set.of(choices);
        return value -> {
            require(value.isString() && allowed.contains(value.asString()));
            return value.asString();
        };
    }

    private static Rule pattern(String expression) {
        Pattern pattern = Pattern.compile(expression);
        return value -> {
            require(value.isString() && pattern.matcher(value.asString()).matches());
            return value.asString();
        };
    }

    private static Rule number(double min, double max) {
        return value -> {
            require(value.isNumber());
            double number = value.doubleValue();
            require(number >= min && number <= max);
            return Math.round(number * 10_000) / 10_000.0;
        };
    }

    private static Object readButtonCount(JsonNode value) {
        require(value.isIntegralNumber() && value.canConvertToInt() && value.intValue() >= 2 && value.intValue() <= 8);
        return value.intValue();
    }

    private static Object readBoolean(JsonNode value) {
        require(value.isBoolean());
        return value.booleanValue();
    }

    private static void require(boolean valid) {
        if (!valid) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "아바타 상세 꾸미기 값을 확인해 주세요.");
        }
    }

    private record Field(Rule rule, String[] names) {
    }

    @FunctionalInterface
    private interface Rule {
        Object read(JsonNode value);
    }
}
