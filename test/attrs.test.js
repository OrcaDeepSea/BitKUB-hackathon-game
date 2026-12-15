const { expect } = require("chai");
const { checkAttrs } = require("../server/attrs");

describe("Weapon stat validation (anti-cheat)", () => {
  it("accepts legal rolls", () => {
    expect(checkAttrs("w_halberd", "d2,r31,ep")).to.equal(null);      // epic: 3 stats
    expect(checkAttrs("w_wood", "")).to.equal(null);                    // common can roll none
    expect(checkAttrs("w_hxbow", "d3,s20")).to.equal(null);
    expect(checkAttrs("w_star", "d4,r40,s25,c12")).to.equal(null);     // mythic max rolls
    expect(checkAttrs("a_ring", "")).to.equal(null);
  });
  it("rejects too many stats for the rarity", () => expect(checkAttrs("w_wood", "d1,r20")).to.match(/number/));
  it("rejects a damage bonus above the rarity cap", () => expect(checkAttrs("w_iron", "d3")).to.match(/damage/));
  it("rejects out-of-range values", () => {
    expect(checkAttrs("w_iron", "r41")).to.match(/range/);
    expect(checkAttrs("w_iron", "s30")).to.match(/speed/);
    expect(checkAttrs("w_iron", "c13")).to.match(/crit/);
  });
  it("rejects an element on a weapon with a fixed element", () => expect(checkAttrs("w_frostbrand", "ef")).to.match(/element/));
  it("rejects piercing on melee weapons", () => expect(checkAttrs("w_halberd", "d1,r10,p1")).to.match(/piercing/));
  it("rejects stats on non-weapons and junk", () => {
    expect(checkAttrs("a_ring", "d1")).to.match(/only weapons/);
    expect(checkAttrs("w_iron", "z9")).to.match(/unknown/);
    expect(checkAttrs("w_iron", "d1,d1")).to.match(/duplicate|number/);
  });
});
