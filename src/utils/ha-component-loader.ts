type CardConstructor = CustomElementConstructor & { getConfigElement(): unknown };

export const loadHaComponents = () => {
  if (!customElements.get('ha-entity-picker')) {
    loadCustomElement<CardConstructor>('hui-entities-card').then((el) => el?.getConfigElement());
  }
};

export const loadCustomElement = async <T extends CustomElementConstructor>(name: string) => {
  const Component = customElements.get(name) as T;
  if (Component) {
    return Component;
  }
  await customElements.whenDefined(name);
  return customElements.get(name) as T;
};
