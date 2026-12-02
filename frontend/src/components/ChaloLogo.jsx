import chaloBusImage from "../assets/chalo-bus.png";

export function ChaloBusMark({ className = "" }) {
  return <img src={chaloBusImage} alt="" aria-hidden="true" className={className} />;
}

export function ChaloLogo({ className = "" }) {
  return <ChaloBusMark className={className} />;
}

export default ChaloLogo;
