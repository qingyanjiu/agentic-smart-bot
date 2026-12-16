// p4's local icon set for web facets: small, dependency-free stroke SVGs sharing one component contract.

import {
	createElement,
	type ForwardRefExoticComponent,
	forwardRef,
	type ReactNode,
	type RefAttributes,
	type SVGProps,
} from "react";

/** Props of every icon: an SVG plus a `size` shortcut for width and height (default 20). */
export interface IconProps extends SVGProps<SVGSVGElement> {
	size?: number | string;
}

/** An icon component: an SVG ref forwarder with the shared icon props. */
export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>;

type SvgPart = {
	readonly tag: "path" | "rect" | "circle";
	readonly props: Readonly<Record<string, string | number>>;
};

const p = (d: string): SvgPart => ({ tag: "path", props: { d } });
const rect = (x: number, y: number, width: number, height: number, rx?: number): SvgPart => ({
	tag: "rect",
	props: { x, y, width, height, ...(rx === undefined ? {} : { rx }) },
});
const circle = (cx: number, cy: number, r: number): SvgPart => ({ tag: "circle", props: { cx, cy, r } });
const dot = (cx: number, cy: number, r = 1.4): SvgPart => ({
	tag: "circle",
	props: { cx, cy, r, fill: "currentColor", stroke: "none" },
});

/** Builds an icon from its parts; decorative (`aria-hidden`) unless named with `aria-label` or `aria-labelledby`. */
function createIcon(displayName: string, ...parts: readonly SvgPart[]): IconComponent {
	const Icon = forwardRef<SVGSVGElement, IconProps>(function SmartBotIcon({ size = 20, children, ...props }, ref) {
		const named = props["aria-label"] != null || props["aria-labelledby"] != null;
		const content: ReactNode[] = [
			...parts.map((part, index) => createElement(part.tag, { key: index, ...part.props })),
			children,
		];
		return createElement(
			"svg",
			{
				...props,
				ref,
				xmlns: "http://www.w3.org/2000/svg",
				width: props.width ?? size,
				height: props.height ?? size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.8,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				role: props.role ?? (named ? "img" : undefined),
				"aria-hidden": props["aria-hidden"] ?? (named ? undefined : true),
				focusable: props.focusable ?? "false",
			},
			...content,
		);
	});
	Icon.displayName = displayName;
	return Icon;
}

export const AddIcon = createIcon("AddIcon", p("M12 5v14M5 12h14"));
export const AppsIcon = createIcon(
	"AppsIcon",
	rect(3, 3, 7, 7, 1.5),
	rect(14, 3, 7, 7, 1.5),
	rect(3, 14, 7, 7, 1.5),
	rect(14, 14, 7, 7, 1.5),
);
export const ArchiveIcon = createIcon(
	"ArchiveIcon",
	rect(3, 4, 18, 4, 1),
	p("M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"),
);
export const ArrowBackIcon = createIcon("ArrowBackIcon", p("M19 12H5M11 18l-6-6 6-6"));
export const ArrowDownwardIcon = createIcon("ArrowDownwardIcon", p("M12 5v14M6 13l6 6 6-6"));
export const ArrowUpwardIcon = createIcon("ArrowUpwardIcon", p("M12 19V5M6 11l6-6 6 6"));
export const AutoAwesomeIcon = createIcon(
	"AutoAwesomeIcon",
	p("M11 3l2.2 5.8L19 11l-5.8 2.2L11 19l-2.2-5.8L3 11l5.8-2.2z"),
	p("M19 3v4M17 5h4"),
);
export const BuildIcon = createIcon(
	"BuildIcon",
	p("M14.5 6.5a4 4 0 0 0-5.6 5.2L4 16.6V20h3.4l4.9-4.9a4 4 0 0 0 5.2-5.6l-2.5 2.5-2.5-2.5z"),
);
export const CalendarMonthIcon = createIcon(
	"CalendarMonthIcon",
	rect(3, 5, 18, 16, 2),
	p("M3 10h18M8 3v4M16 3v4"),
	dot(8, 14, 1),
	dot(12, 14, 1),
	dot(16, 14, 1),
	dot(8, 17.5, 1),
	dot(12, 17.5, 1),
);
export const ChatBubbleIcon = createIcon(
	"ChatBubbleIcon",
	p("M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"),
);
export const CheckIcon = createIcon("CheckIcon", p("M5 12.5l4.5 4.5L19 7.5"));
export const ChevronLeftIcon = createIcon("ChevronLeftIcon", p("M15 6l-6 6 6 6"));
export const ChevronRightIcon = createIcon("ChevronRightIcon", p("M9 6l6 6-6 6"));
export const CloseIcon = createIcon("CloseIcon", p("M6 6l12 12M18 6L6 18"));
export const CloseSmallIcon = createIcon("CloseSmallIcon", p("M8 8l8 8M16 8l-8 8"));
export const CloudIcon = createIcon("CloudIcon", p("M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5 4.5 4.5 0 0 0 7 18z"));
export const CodeIcon = createIcon("CodeIcon", p("M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"));
export const CompressIcon = createIcon(
	"CompressIcon",
	p("M4 9V4h5M4 4l6 6M20 15v5h-5M20 20l-6-6M15 4h5v5M20 4l-6 6M9 20H4v-5M4 20l6-6"),
);
export const ComputerIcon = createIcon("ComputerIcon", rect(3, 4, 18, 12, 2), p("M9 20h6M12 16v4"));
export const DataObjectIcon = createIcon(
	"DataObjectIcon",
	p("M8 4C6 4 6 7 6 8s-1 3-3 4c2 1 3 2 3 4s0 4 2 4M16 4c2 0 2 3 2 4s1 3 3 4c-2 1-3 2-3 4s0 4-2 4"),
);
export const DeleteIcon = createIcon("DeleteIcon", p("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"));
export const DescriptionIcon = createIcon("DescriptionIcon", p("M6 3h8l4 4v14H6z"), p("M14 3v4h4M9 12h6M9 16h6"));
export const DockToRightIcon = createIcon("DockToRightIcon", rect(3, 4, 18, 16, 2), p("M15 4v16"));
export const DownloadIcon = createIcon("DownloadIcon", p("M12 4v11M7 10l5 5 5-5M4 19h16"));
export const DraftIcon = createIcon("DraftIcon", p("M6 3h8l4 4v14H6z"), p("M14 3v4h4"));
export const EditIcon = createIcon("EditIcon", p("M4 20l4-1 11-11-3-3L5 16zM13 7l3 3"));
export const EditSquareIcon = createIcon(
	"EditSquareIcon",
	p("M12 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-7"),
	p("M18 3l3 3-9 9-4 1 1-4z"),
);
export const ErrorIcon = createIcon("ErrorIcon", circle(12, 12, 9), p("M12 7v6"), dot(12, 16.5, 1));
export const ExpandLessIcon = createIcon("ExpandLessIcon", p("M6 15l6-6 6 6"));
export const ExpandMoreIcon = createIcon("ExpandMoreIcon", p("M6 9l6 6 6-6"));
export const FolderIcon = createIcon(
	"FolderIcon",
	p("M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"),
);
export const FolderOpenIcon = createIcon(
	"FolderOpenIcon",
	p("M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1H5l-2 9zM5 19l2-9h14l-2 9z"),
);
export const ForumIcon = createIcon(
	"ForumIcon",
	p("M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3a2 2 0 0 1-2-2V7a2 2 0 0 1 1-2z"),
	p("M17 9h2a2 2 0 0 1 2 2v7l-3-2h-5"),
);
export const GroupIcon = createIcon(
	"GroupIcon",
	circle(9, 8, 3),
	p("M3 20a6 6 0 0 1 12 0"),
	circle(17, 9, 2.5),
	p("M16 14a5 5 0 0 1 5 5"),
);
export const HistoryIcon = createIcon("HistoryIcon", p("M4 12a8 8 0 1 0 2-5.3L4 9M4 4v5h5"), p("M12 8v4l3 2"));
export const HomeIcon = createIcon("HomeIcon", p("M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6"));
export const HowToVoteIcon = createIcon(
	"HowToVoteIcon",
	rect(5, 10, 14, 10, 1),
	p("M8 10l8-8M10 10l8-8"),
	p("M9 15l2 2 4-4"),
);
export const InfoIcon = createIcon("InfoIcon", circle(12, 12, 9), p("M12 11v6"), dot(12, 7.5, 1));
export const KeyboardArrowDownIcon = createIcon("KeyboardArrowDownIcon", p("M8 10l4 4 4-4"));
export const KeyIcon = createIcon("KeyIcon", circle(8, 15, 4), p("M11 12l8-8M16 7l2 2M18.5 4.5l2 2"));
export const LanIcon = createIcon(
	"LanIcon",
	rect(9, 3, 6, 4, 1),
	rect(2, 17, 6, 4, 1),
	rect(16, 17, 6, 4, 1),
	p("M12 7v4M5 17v-3h14v3M12 11v3"),
);
export const LayersIcon = createIcon("LayersIcon", p("M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"));
export const LinkIcon = createIcon(
	"LinkIcon",
	p("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"),
);
export const LockIcon = createIcon("LockIcon", rect(5, 10, 14, 11, 2), p("M8 10V7a4 4 0 0 1 8 0v3M12 14v3"));
export const LogoutIcon = createIcon(
	"LogoutIcon",
	p("M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5"),
	p("M14 8l4 4-4 4M18 12H9"),
);
export const MenuIcon = createIcon("MenuIcon", p("M4 6h16M4 12h16M4 18h16"));
export const MoreHorizIcon = createIcon("MoreHorizIcon", dot(5, 12, 1.7), dot(12, 12, 1.7), dot(19, 12, 1.7));
export const MoveUpIcon = createIcon("MoveUpIcon", p("M12 20V4M6 10l6-6 6 6"));
export const PersonAddIcon = createIcon("PersonAddIcon", circle(10, 8, 3.5), p("M3 20a7 7 0 0 1 14 0M19 8v6M16 11h6"));
export const PersonIcon = createIcon("PersonIcon", circle(12, 8, 4), p("M4 21a8 8 0 0 1 16 0"));
export const PersonRemoveIcon = createIcon("PersonRemoveIcon", circle(10, 8, 3.5), p("M3 20a7 7 0 0 1 14 0M16 11h6"));
export const RefreshIcon = createIcon(
	"RefreshIcon",
	p("M20 12a8 8 0 0 1-14.4 4.8M4 12a8 8 0 0 1 14.4-4.8M18 3v5h-5M6 21v-5h5"),
);
export const ReplyIcon = createIcon("ReplyIcon", p("M9 7L4 12l5 5M4 12h9a7 7 0 0 1 7 7"));
export const RestartAltIcon = createIcon("RestartAltIcon", p("M4 12a8 8 0 1 1 2.3 5.7M4 18v-6h6"));
export const SearchIcon = createIcon("SearchIcon", circle(10.5, 10.5, 6.5), p("M15.5 15.5L21 21"));
export const SettingsIcon = createIcon(
	"SettingsIcon",
	circle(12, 12, 3),
	p("M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"),
);
export const ShapesIcon = createIcon("ShapesIcon", p("M12 3l8 14H4z"), circle(5, 17, 2.5), rect(14, 15, 5, 5, 1));
export const SmartToyIcon = createIcon(
	"SmartToyIcon",
	rect(4, 8, 16, 11, 3),
	p("M12 4v4M9 4h6M2 12v3M22 12v3M9 13v2M15 13v2M9 17h6"),
);
export const StepsIcon = createIcon("StepsIcon", p("M4 7h6M4 12h10M4 17h16"));
export const StopCircleIcon = createIcon("StopCircleIcon", circle(12, 12, 9), rect(9, 9, 6, 6, 1));
export const TerminalIcon = createIcon("TerminalIcon", rect(3, 4, 18, 16, 2), p("M7 9l3 3-3 3M12 15h5"));
export const UnarchiveIcon = createIcon(
	"UnarchiveIcon",
	rect(3, 4, 18, 4, 1),
	p("M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M12 17v-6M9 13l3-3 3 3"),
);
export const UploadFileIcon = createIcon("UploadFileIcon", p("M6 3h8l4 4v14H6z"), p("M14 3v4h4M12 17v-6M9 14l3-3 3 3"));
export const VisibilityIcon = createIcon(
	"VisibilityIcon",
	p("M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"),
	circle(12, 12, 2.8),
);
export const VisibilityOffIcon = createIcon(
	"VisibilityOffIcon",
	p(
		"M4 4l16 16M9.5 6.5A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.7M6 7.7A17 17 0 0 0 2 12s3.5 6 10 6c1 0 2-.2 2.7-.5",
	),
);
export const WarningIcon = createIcon("WarningIcon", p("M12 3l10 18H2z"), p("M12 9v5"), dot(12, 17.5, 1));
