export class CustomMinHeap {
    constructor() {
        this.heapData = [];
    }

    size() {
        return this.heapData.length;
    }

    isEmpty() {
        return this.heapData.length === 0;
    }

    insert(nodeItem) {
        this.heapData.push(nodeItem);
        this._bubbleUp(this.heapData.length - 1);
    }

    extractMin() {
        if (this.isEmpty()) return null;
        const minElement = this.heapData[0];
        const lastElement = this.heapData.pop();
        
        if (this.heapData.length > 0) {
            this.heapData[0] = lastElement;
            this._sinkDown(0);
        }
        return minElement;
    }

    _bubbleUp(currentIndex) {
        let idx = currentIndex;
        while (idx > 0) {
            let parentIdx = Math.floor((idx - 1) / 2);
            if (this.heapData[idx].priority >= this.heapData[parentIdx].priority) break;
            
            let temp = this.heapData[idx];
            this.heapData[idx] = this.heapData[parentIdx];
            this.heapData[parentIdx] = temp;
            idx = parentIdx;
        }
    }

    _sinkDown(currentIndex) {
        let idx = currentIndex;
        const length = this.heapData.length;
        let element = this.heapData[idx];

        while (true) {
            let leftChildIdx = 2 * idx + 1;
            let rightChildIdx = 2 * idx + 2;
            let swapIdx = null;

            if (leftChildIdx < length) {
                if (this.heapData[leftChildIdx].priority < element.priority) {
                    swapIdx = leftChildIdx;
                }
            }

            if (rightChildIdx < length) {
                const comparisonMetric = swapIdx === null ? element.priority : this.heapData[leftChildIdx].priority;
                if (this.heapData[rightChildIdx].priority < comparisonMetric) {
                    swapIdx = rightChildIdx;
                }
            }

            if (swapIdx === null) break;
            this.heapData[idx] = this.heapData[swapIdx];
            this.heapData[swapIdx] = element;
            idx = swapIdx;
        }
    }
}