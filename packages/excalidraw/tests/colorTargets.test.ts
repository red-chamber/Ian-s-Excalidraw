import {
  getColorTargetAppStateUpdates,
  resolveColorTarget,
} from "../actions/colorTargets";

it("keeps stroke and background color defaults independent", () => {
  expect(resolveColorTarget("strokeColor").customizableTopPicks).toBe(
    "elementStroke",
  );
  expect(resolveColorTarget("backgroundColor").customizableTopPicks).toBe(
    "elementBackground",
  );
  expect(getColorTargetAppStateUpdates("strokeColor", "#e03131")).toEqual({
    currentItemStrokeColor: "#e03131",
  });
  expect(
    getColorTargetAppStateUpdates("backgroundColor", "transparent"),
  ).toEqual({ currentItemBackgroundColor: "transparent" });
});
