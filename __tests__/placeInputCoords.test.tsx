import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PlaceInput } from "@/components/relocation/PlaceInput";

vi.mock("@/components/LocationPickerInner", () => ({ default: () => null }));

describe("PlaceInput: 緯度経度の直接入力", () => {
  it("空の状態から緯度と経度を入力して座標を渡す", () => {
    const onChange = vi.fn();
    render(
      <PlaceInput label="目的地" lat={null} lon={null} onChange={onChange} />,
    );
    fireEvent.click(screen.getByText(/緯度経度を直接入れる/));
    fireEvent.change(screen.getByPlaceholderText("緯度"), {
      target: { value: "35.1709" },
    });
    fireEvent.change(screen.getByPlaceholderText("経度"), {
      target: { value: "136.8815" },
    });
    expect(onChange).toHaveBeenCalledWith(35.1709, 136.8815);
  });

  it("片方だけでは確定せず、入力した文字を残す", () => {
    const onChange = vi.fn();
    render(
      <PlaceInput label="目的地" lat={null} lon={null} onChange={onChange} />,
    );
    fireEvent.click(screen.getByText(/緯度経度を直接入れる/));
    const latitude = screen.getByPlaceholderText("緯度") as HTMLInputElement;
    fireEvent.change(latitude, { target: { value: "35.1709" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(latitude.value).toBe("35.1709");
  });

  it("範囲外の緯度は確定しない", () => {
    const onChange = vi.fn();
    render(
      <PlaceInput label="目的地" lat={null} lon={null} onChange={onChange} />,
    );
    fireEvent.click(screen.getByText(/緯度経度を直接入れる/));
    fireEvent.change(screen.getByPlaceholderText("緯度"), {
      target: { value: "120" },
    });
    fireEvent.change(screen.getByPlaceholderText("経度"), {
      target: { value: "136.8815" },
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("外から点が変わったら欄もその値になる", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PlaceInput label="目的地" lat={null} lon={null} onChange={onChange} />,
    );
    fireEvent.click(screen.getByText(/緯度経度を直接入れる/));
    rerender(
      <PlaceInput label="目的地" lat={35.5} lon={137.25} onChange={onChange} />,
    );
    expect(
      (screen.getByPlaceholderText("緯度") as HTMLInputElement).value,
    ).toBe("35.5");
    expect(
      (screen.getByPlaceholderText("経度") as HTMLInputElement).value,
    ).toBe("137.25");
  });
});
