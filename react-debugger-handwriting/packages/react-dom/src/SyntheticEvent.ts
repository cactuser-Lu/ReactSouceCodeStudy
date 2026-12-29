import type { Container } from './hostConfig';
import { Props } from 'shared/ReactTypes';

export const elementPropsKey = '__props';

const validEventTypeList = ['click'];

type EventCallback = (e: Event) => void;

interface Paths {
	capture: EventCallback[];
	bubble: EventCallback[];
}

interface SyntheticEvent extends Event {
	__stopPropagation: boolean;
}

export interface DOMElement extends Element {
	[elementPropsKey]: Props;
}

export function updateFiberProps(node: DOMElement, props: Props) {
	node[elementPropsKey] = props;
}

export function initEvent(_container: Container, _eventType: string): void {
	if (!validEventTypeList.includes(_eventType)) {
		console.warn('不支持这个事件', _eventType);
		return;
	}
	_container.addEventListener(_eventType, (e: Event) => {
		dispatchEvent(_container, _eventType, e);
	});
}

function dispatchEvent(container: Container, eventType: string, e: Event) {
	const targetElement = e.target;
	if (targetElement === null) {
		console.warn('这个事件不存在', e);
		return;
	}

	const { bubble, capture } = collectPaths(
		targetElement as DOMElement,
		container,
		eventType
	);

	const syntheticEvent = createSyntheticEvent(e);

	triggerEventFlow(capture, syntheticEvent);

	if (!syntheticEvent.__stopPropagation) {
		triggerEventFlow(bubble, syntheticEvent);
	}
}

function collectPaths(
	targetElement: DOMElement,
	container: Container,
	eventType: string
) {
	const paths: Paths = {
		capture: [],
		bubble: []
	};

	while (targetElement && targetElement !== container) {
		const elementProps = targetElement[elementPropsKey];
		if (elementProps) {
			const cbNameList = getEventCallbackNameFromEventType(eventType);
			cbNameList?.forEach((cbName, i) => {
				const cb = elementProps[cbName];
				if (cb) {
					if (i === 0) paths.capture.unshift(cb);
					else paths.bubble.push(cb);
				}
			});
		}
		targetElement = targetElement.parentNode as DOMElement;
	}
	return paths;
}

function getEventCallbackNameFromEventType(eventType: string) {
	return {
		click: ['onClickCapture', 'onClick']
	}[eventType];
}

function createSyntheticEvent(e: Event) {
	const syntheticEvent = e as SyntheticEvent;
	const originStopPropagation = e.stopPropagation;
	syntheticEvent.__stopPropagation = false;
	syntheticEvent.stopPropagation = () => {
		syntheticEvent.__stopPropagation = true;
		originStopPropagation.call(e);
	};

	return syntheticEvent;
}

function triggerEventFlow(
	paths: EventCallback[],
	syntheticEvent: SyntheticEvent
) {
	for (let i = 0; i < paths.length; i++) {
		const cb = paths[i];
		cb.call(null, syntheticEvent);

		if (syntheticEvent.__stopPropagation) {
			break;
		}
	}
}
