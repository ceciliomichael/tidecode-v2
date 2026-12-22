// UI preview only. Provider integration will supply the actual catalog and capabilities.
export const mockModelOptions = [
  { value: 'gpt-6.1-sol', label: 'gpt-6.1-sol', efforts: ['Low', 'Medium', 'High', 'XHigh', 'Max'], defaultEffort: 'Medium' },
  { value: 'claude-haiku-4.5', label: 'Claude Haiku 4.5', efforts: [], defaultEffort: '' },
]

export interface MockModelSelection {
  model: string
  effort: string
}

export const defaultMockModelSelection: MockModelSelection = {
  model: mockModelOptions[0].value,
  effort: mockModelOptions[0].defaultEffort,
}
