import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Product } from "@/lib/catalog";
import type { Pt } from "@/lib/store";
import {
  APPAREL_FRAME, BAY_LAYOUT, chooseShoulders, headFrom, lookShowLayout, shouldersFromHead, BAYS, WALKABLE, apparelPlacement, bayInView, bayOf, clampToWalkable, dressFigure,
  closeUp, facing, FIGURES, footwearPlacement, groupByBay, imageForColour, SHOULDER_RATIO, slotPositions, viewpoint,
} from "@/lib/store";
import { Collections } from "@/components/store/Collections";
import { StoreExperience } from "@/components/store/StoreExperience";
import { TryOn } from "@/components/TryOn";

let n = 0;
const product = (department: string, category: string, extra: Partial<Product> = {}): Product => ({
  id: `00000000-0000-7000-8000-${String(++n).padStart(12, "0")}`, brand: "Brand", name: `${department} ${category} ${n}`, description: null,
  department: department as Product["department"], category, price: 1000 + n, mrp: 2000, tryOnReady: true, rating: { average: 4, count: 10 },
  colours: [{ name: "Navy", hex: "#293359" }, { name: "Wine", hex: "#8C3345" }], sizes: ["M"],
  images: [{ id: "i1", url: "/api/v1/products/x/images/1" }, { id: "i2", url: "/api/v1/products/x/images/2" }], ...extra,
} as Product);

describe("store layout", () => {
  it("puts shoes in the shoe gallery and other pieces in their department's bay", () => {
    expect(bayOf({ department: "Men", category: "Shoes" })).toBe("Footwear");
    expect(bayOf({ department: "Kids", category: "Dresses" })).toBe("Kids");
    expect(bayOf({ department: "Beauty", category: "Accessories" })).toBeNull();
    const grouped = groupByBay([product("Women", "Dresses"), product("Women", "Shoes"), product("Home", "Bags"), ...Array.from({ length: 8 }, () => product("Men", "Knitwear"))]);
    expect(grouped.Women).toHaveLength(1);
    expect(grouped.Footwear).toHaveLength(1);
    expect(grouped.Men).toHaveLength(6); // capped at the bay's capacity
  });

  it("stands mannequins in a row along each bay, facing into the room", () => {
    for (const bay of BAYS) {
      const slots = slotPositions(bay, 5);
      const { normal, spacing } = BAY_LAYOUT[bay];
      const along = { x: -normal.z, z: normal.x };
      const steps = slots.slice(1).map((s, i) => (s.x - slots[i].x) * along.x + (s.z - slots[i].z) * along.z);
      steps.forEach((d) => expect(d).toBeCloseTo(spacing));
      // Facing: a model rotated by facing(bay) looks along the bay's normal.
      expect(Math.sin(facing(bay))).toBeCloseTo(normal.x);
      expect(Math.cos(facing(bay))).toBeCloseTo(normal.z);
    }
  });

  it("each bay's viewpoint is walkable and looks at that bay", () => {
    for (const bay of BAYS) {
      const v = viewpoint(bay);
      expect(clampToWalkable(v)).toEqual({ x: v.x, z: v.z });
      expect(bayInView(v, v.yaw)).toBe(bay);
    }
    expect(clampToWalkable({ x: 99, z: -99 })).toEqual({ x: WALKABLE.maxX, z: WALKABLE.minZ });
  });

  it("dresses a figure with the image's shoulders on its shoulders", () => {
    const f = FIGURES.Men;
    const d = dressFigure(f);
    const imageTop = d.centreY + d.height / 2;
    expect(imageTop - APPAREL_FRAME.shoulderY * d.height).toBeCloseTo(f.height * SHOULDER_RATIO);
    expect(d.width * APPAREL_FRAME.shoulderSpan).toBeGreaterThan(f.shoulder);
  });

  it("picks the image for a colour, falling back to the first", () => {
    const p = product("Women", "Dresses");
    expect(imageForColour(p, "Wine")).toBe(p.images[1].url);
    expect(imageForColour(p, "Mauve")).toBe(p.images[0].url);
    expect(imageForColour({ ...p, images: [] }, "Wine")).toBeUndefined();
  });
});

describe("try-on placement", () => {
  it("scales a garment to the shoulders and anchors it there", () => {
    const p = apparelPlacement({ x: 300, y: 200 }, { x: 400, y: 200 }, 1);
    expect(p.cx).toBe(350);
    expect(p.cy).toBe(200);
    expect(p.w * APPAREL_FRAME.shoulderSpan).toBeCloseTo(100);
    expect(p.anchorY).toBeCloseTo(p.h * APPAREL_FRAME.shoulderY);
    expect(p.angle).toBe(0);
  });

  it("keeps the garment upright whichever shoulder comes first, and tilts with them", () => {
    expect(apparelPlacement({ x: 400, y: 200 }, { x: 300, y: 200 }).angle).toBeCloseTo(0);
    expect(apparelPlacement({ x: 300, y: 200 }, { x: 400, y: 210 }).angle).toBeCloseTo(Math.atan2(10, 100));
  });

  it("stands shoes on the lower heel", () => {
    const p = footwearPlacement({ x: 100, y: 400 }, { x: 160, y: 402 }, { x: 98, y: 420 }, { x: 162, y: 424 });
    expect(p.cx).toBe(130);
    expect(p.cy).toBe(424);
    expect(p.w).toBeGreaterThan(60);
  });
});

describe("close-up photos", () => {
  // Landmarks measured on a real 354×440 passport photo.
  const head = headFrom([{ x: 215, y: 163 }, { x: 136, y: 161 }], [{ x: 248, y: 171 }, { x: 110, y: 170 }], [{ x: 202, y: 238 }, { x: 149, y: 239 }]);

  it("reads the head's size and position from eyes, ears and mouth", () => {
    expect(head.earSpan).toBeCloseTo(138, 0);
    expect(head.cx).toBe(179);
    expect(head.chinY).toBeGreaterThan(238);
    expect(headFrom([{ x: 215, y: 163 }, { x: 136, y: 161 }], [null, null], null).earSpan).toBeCloseTo(79 * 1.75, 0);
  });

  it("judges the shoulders from the head close to where the pose model put them on that photo", () => {
    const [a, b] = shouldersFromHead(head);
    expect(a.y).toBeCloseTo(385, -1);
    expect(b.x - a.x).toBeCloseTo(329, -1);
  });

  it("keeps plausible detected shoulders and replaces implausible ones", () => {
    const real: [Pt, Pt] = [{ x: 19, y: 374 }, { x: 347, y: 395 }];
    expect(chooseShoulders(real, head)).toBe(real);
    const squashed: [Pt, Pt] = [{ x: 170, y: 430 }, { x: 190, y: 430 }];
    expect(chooseShoulders(squashed, head)).toEqual(shouldersFromHead(head));
    expect(chooseShoulders(null, head)).toEqual(shouldersFromHead(head));
    expect(chooseShoulders(null, null)).toBeNull();
  });

  it("fits the head and the whole garment on the stage, centred", () => {
    const [a, b] = shouldersFromHead(head);
    const place = apparelPlacement(a, b);
    const stage = { width: 720, height: 1080 };
    const L = lookShowLayout(40, place, stage);
    expect(L.y + 40 * L.scale).toBeCloseTo(stage.height * 0.08);
    expect(L.floorY).toBeLessThanOrEqual(stage.height * 0.9);
    expect(L.x + place.cx * L.scale).toBeCloseTo(stage.width / 2);
  });
});

describe("landing store", () => {
  it("falls back to the collections when the browser has no WebGL, and lists every department", async () => {
    const products = [product("Women", "Dresses"), product("Men", "Casual wear"), product("Kids", "Dresses"), product("Men", "Shoes")];
    render(<><StoreExperience products={products} /><Collections products={products} /></>);
    expect(await screen.findByText(/can't show the 3D store/)).toBeInTheDocument();
    for (const name of ["Women", "Men", "Kids", "Footwear"]) expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    for (const title of ["The Women's Salon", "The Men's Atelier", "The Kids' Corner", "The Shoe Gallery"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "See all footwear" })).toHaveAttribute("href", "/shop?category=Shoes");
  });
});

describe("camera try-on", () => {
  it("explains what happens to the picture, and offers a photo when the camera is declined", async () => {
    const getUserMedia = vi.fn().mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    // The pose model check passes; the camera is what fails.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    vi.doMock("@mediapipe/tasks-vision", () => ({
      FilesetResolver: { forVisionTasks: vi.fn().mockResolvedValue({}) },
      PoseLandmarker: { createFromOptions: vi.fn().mockResolvedValue({ close: vi.fn(), detectForVideo: vi.fn() }) },
    }));
    const onClose = vi.fn();
    render(<TryOn product={product("Women", "Dresses")} onClose={onClose} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("stay on this device");
    expect(screen.getByRole("dialog")).toHaveTextContent("even a passport-size one");
    await userEvent.click(screen.getByRole("button", { name: "Start camera" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera permission was declined");
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ facingMode: "user" }), audio: false }));
    expect(screen.getByRole("button", { name: "Upload a photo" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("asks for the feet when trying on shoes", () => {
    render(<TryOn product={product("Men", "Shoes")} onClose={() => {}} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Point your camera at your feet");
  });
});

describe("close-up of a product", () => {
  it("stands on walkable floor, fits the display, and turns to leave room for the panel", () => {
    for (const bay of BAYS) {
      const at = slotPositions(bay, 4)[0];
      const frame = { low: 0, high: 1.8 };
      const centred = closeUp(bay, at, frame, 2, 0), aside = closeUp(bay, at, frame, 2, 0.2);
      expect(clampToWalkable(centred)).toEqual({ x: centred.x, z: centred.z });
      const dist = Math.hypot(at.x - centred.x, at.z - centred.z);
      expect(2 * dist * Math.tan((centred.fov * Math.PI) / 360)).toBeGreaterThan(1.8);
      expect(centred.pitch).toBeLessThan(0);
      expect(aside.yaw).toBeLessThan(centred.yaw); // looking right puts the product on the left
    }
  });
});
