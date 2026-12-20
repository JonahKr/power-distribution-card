# power-distribution-card
[![GitHub package.json version](https://img.shields.io/github/package-json/v/JonahKr/power-distribution-card)](https://github.com/JonahKr/power-distribution-card/blob/master/package.json)
[![Actions Status](https://github.com/JonahKr/power-distribution-card/workflows/Build/badge.svg)](https://github.com/JonahKr/power-distribution-card/actions)
[![GitHub license](https://img.shields.io/github/license/JonahKr/power-distribution-card)](https://img.shields.io/github/license/JonahKr/power-distribution-card/blob/master/LICENSE) 
[![hacs_badge](https://img.shields.io/badge/HACS-Default-orange.svg)](https://github.com/hacs/integration)
<a href="https://www.buymeacoffee.com/JonahKr" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-blue.png" alt="Buy Me A Coffee" height="20px" width="83px" ></a>
<br/>

<div>
<i>Inspired by</i>
<img height="40px" alt="e3dc-logo" href="https://www.e3dc.com/en/#Intro" src="https://user-images.githubusercontent.com/38377070/95522835-7de46d80-09cd-11eb-9aae-55657aa3caae.png"/>
</div>
<br/>
<h1 align="center">The Lovelace Card for visualizing power distributions.</h1>
<p align="center">
<img src="https://user-images.githubusercontent.com/38377070/103143008-389f2480-470e-11eb-945a-68115febef8a.gif"/>
</p>
<p align="center">
<a href="https://jonahkr.github.io/power-distribution-card/"><b>▶ Try the live demo</b></a> – the card running in your browser with simulated sensors, no Home Assistant needed.
</p>

<br/>

</div>

<div id="toc">
  <h2> Table of Contents </h2>
  <ul>
    <!-- ha-marketplace:exclude-start -->
    <li>
      <h3><a href="#installation">Installation</a></h3>
    </li>
    <!-- ha-marketplace:exclude-end -->
    <li>
      <h3><a href="#configuration">Configuration</a></h3>
      <h4><a href="#presets">Presets</a></h4>
      <h4><a href="#simple">Simple Configuration</a></h4>
      <h4><a href="#yaml">YAML Configuration</a></h4>
      <h4><a href="#animation">Animation Options</a></h4>
      <h4><a href="#center">Center Panel</a></h4>
      <h4><a href="#entity">Advanced Configuration</a></h4>
      <h4><a href="#colors">Value dependent colors</a></h4>
    </li>
    <li>
      <h3><a href="#faq">FAQs</a></h2>
    </li>
  </ul>
<br/>
</div>

<hr>

<br/>


<!-- ha-marketplace:exclude-start -->
<div id="installation">
<h1> Installation</h1>

<h2> Installation via the Marketplace <img src="https://img.shields.io/badge/-Recommended-%2303a9f4"/> </h2>

On Home Assistant 2026.11 and newer, HACS is built in as the **Marketplace**:

1. Go to **Settings → Marketplace**.
2. Search for `Power Distribution Card` (listed under **Dashboard**) and download it.
3. Refresh your browser.

<h2> Installation via <a href="https://hacs.xyz/">HACS</a> (Home Assistant 2026.10 and older)</h2>

1. Make sure the [HACS](https://github.com/hacs/integration) custom integration is installed and working.
2. Search for `power-distribution-card` and add it through HACS
3. Refresh home-assistant.

<h2> Manual installation</h2>

1. Download the latest release of the [power-distribution-card](http://www.github.com/JonahKr/power-distribution-card/releases/latest/download/power-distribution-card.js)
2. Place the file in your `config/www` folder
3. Include the card code in your `ui-lovelace-card.yaml`
  ```yaml
  resources:
    - url: /local/power-distribution-card.js
      type: module
  ```
  Or alternatively set it up via the UI: 
  `Configuration -> Lovelace Dashboards -> Resources (TAB)`
  For more guidance check out the [docs](https://developers.home-assistant.io/docs/frontend/custom-ui/registering-resources/).

<br/>
</div>

***
<!-- ha-marketplace:exclude-end -->

<br/>

<div id="configuration">
<h1> Configuration</h1>

<div id="presets">
<h3>Presets</h3>

Every Sensor you want to add has to use one of the Presets. You can add as many of these as you want.

<table style="text-align: center;">
<tr>
  <td>
    <img height="60px" alt="mdi-battery-outline" src="https://user-images.githubusercontent.com/38377070/95509029-356c8600-09b4-11eb-834d-1c05cdb9758e.png"/>
  <td>
    <img height="60px" alt="mdi-electirc-car" src="https://user-images.githubusercontent.com/38377070/95509040-369db300-09b4-11eb-8caa-046c5b2999d2.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-lightbulb" src="https://user-images.githubusercontent.com/38377070/95515835-87b2a480-09be-11eb-92af-45a97c895cda.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-transmission-tower" src="https://user-images.githubusercontent.com/38377070/95508865-ee7e9080-09b3-11eb-8981-eab0969cecac.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-home-assistant" src="https://user-images.githubusercontent.com/38377070/95509151-66e55180-09b4-11eb-9228-585dcde1d40e.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-hydro-power" src="https://user-images.githubusercontent.com/38377070/95515201-85037f80-09bd-11eb-8603-31eb4c70b83b.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-pool" src="https://user-images.githubusercontent.com/38377070/95515296-abc1b600-09bd-11eb-8b81-1e6fbbddb7c3.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-lightning-bolt-outline" src="https://user-images.githubusercontent.com/38377070/95509102-50d79100-09b4-11eb-96ea-8a544db60ccb.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-solar-power" src="https://user-images.githubusercontent.com/38377070/95516097-03145600-09bf-11eb-9027-37593379e1c2.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-wind-turbine" src="https://user-images.githubusercontent.com/38377070/95516203-2b9c5000-09bf-11eb-9fd0-a3a87447f30e.png"/>
  </td>
  <td>
    <img height="60px" alt="mdi-radiator" src="https://user-images.githubusercontent.com/38377070/151670027-67edf52c-1f7f-47a6-8f2a-1ee1a68b5906.png"/>
  </td>
</tr>
<tr>
  <td>battery</td>
  <td>car_charger</td>
  <td>consumer</td>
  <td>grid</td>
  <td>home</td>
  <td>hydro</td>
  <td>pool</td>
  <td>producer</td>
  <td>solar</td>
  <td>wind</td>
  <td>heating</td>
</tr>
<tr>
  <td>
    Any Home Battery e.g. <a href="https://www.e3dc.com/en/#Intro">E3dc</a>, <a href="https://www.tesla.com/en_eu/powerwall">Powerwall</a>
  </td>
  <td>
    Any Electric Car Charger
  </td>
  <td>
    A custom home power consumer
  </td>
  <td>
    The interface to the power grid
  </td>
  <td>
    Your Home's power consumption
  </td>
  <td>
    Hydropower setup like <a href="https://www.turbulent.be/">Turbulent</a>
  </td>
  <td>
    pool heater or pump
  </td>
  <td>
    custom home power producer
  </td>
  <td>
    Power coming from Solar
  </td>
  <td>
    Power coming from Wind
  </td>
  <td>
    Radiators
  </td>
</tr>
</table>

The presets *consumer* and *producer* enable to add any custom device into your Card with just a bit of tweaking.
</div>
<br/>
<div id="simple">

## Simple Configuration 🛠️ <img src="https://img.shields.io/badge/-Recommended-%2303a9f4"/>

With Version 2.0 a Visual Editor got introduced.
You can find the Card in your Card Selector probably at the bottom.
From there on you can configure your way to your custom Card.
The easiest way to get your Card up and running, is by defining the entities for the presets directly.
<br/>

<p align="center">
<img src="https://github.com/user-attachments/assets/d83e941c-0436-4efc-8060-ba3cbcd457d1" />
</p>
<br/>

```diff
! Please Check for every Sensor: positive sensor values = production, negative values = consumption
! If this is the other way around in your Case, check the `invert_value` setting (Advanced Configuration)!
```

<p align="center">
<img src="https://github.com/user-attachments/assets/e3b25a1f-3438-4b04-8174-9093473ec05b"/>
</p>


### Placeholder
By submitting an empty entity_id and preset, you will generate a plain transparent placeholder item which can be used to further customize your layout.
Alternatively you can use the provided `placeholder` preset.
<p align="center">
<img src="https://user-images.githubusercontent.com/38377070/124113882-3676a380-da6c-11eb-8f3e-db00466fd601.png"/>
</p>
</div>
<br/><br/>


<div id="yaml">

## YAML Only

If you are a real hardcore YAML connoisseur here is a basic example to get things started:
```yaml
type: 'custom:power-distribution-card'
title: Title
animation: flash
entities:
  - entity: sensor.e3dc_home
    preset: home
  - entity: sensor.e3dc_solar
    preset: solar
  - entity: sensor.e3dc_battery
    preset: battery
center:
  type: bars
  bars:
    - preset: autarky
      name: autarky
    - preset: ratio
      name: ratio
```
You can find all options for every entity <a href="#entity">here</a>.
If you want to further modify the center panel youz can find the documentation <a href="#center">here</a>.
</div>
<br/><br/>


<div id="animation">

## Animation

For the animation you have 3 options: `flash`, `slide`, `none`
```yaml
type: 'custom:power-distribution-card'
animation: 'slide'
```
</div>
<br/>

<div id="center">

## Center Panel

For customizing the Center Panel you basically have 3 Options:

### None 🕳️

the *void* 

<br/>

### Bars 📊

Bars have the following Settings:
| Setting               | type          | example           | description  |
| --------------------- |:-------------:|:-----------------:| :------------|
| `bar_color`           | string        | red, #C1C1C1      | You can pass any string that CSS will accept as a color. |
| `bar_bg_color`        | string        | red, #C1C1C1      | The Background Color of the Bar. You can pass any string that CSS will accept as a color. |
| `entity`              | string        | sensor.ln_autarky | You can specify the entity_id here as well. Required when `preset` is not `autarky` or `ratio`. |
| `invert_value`        | bool          | false             | This will invert the value received from HASS. |
| `lower_bound`         | number        | 0                 | Lower bound for bar fill scaling (default: 0). Values at or below this show an empty bar. |
| `name`                | string        | Eigenstrom        | Feel free to change the displayed name of the element. |
| `preset`              | `'autarky'` \| `'ratio'` \| `''` | `autarky` | `autarky`/`ratio` auto-calculate from entity totals. Use `''` (empty string) with an `entity` for a custom bar. |
| `tap_action`          | Action Config | [Configuration](https://www.home-assistant.io/lovelace/actions/#configuration-variables) | Single tap action for item. |
| `double_tap_action`   | Action Config | [Configuration](https://www.home-assistant.io/lovelace/actions/#configuration-variables) | Double tap action for item. |
| `unit_of_measurement` | string        | *W* , *kW*        | Default: %; The Unit of the sensor value. **Should be detected automatically!** |
| `upper_bound`         | number        | 100               | Upper bound for bar fill scaling (default: 100). Values at or above this show a full bar. |

<br/>

<p align="center">
<img src="https://github.com/user-attachments/assets/b56a9980-5248-4c7f-a029-161920bc68d2"/>
</p>

<br/>

### Cards 🃏


<p align="center">
<img width="600px" src="https://user-images.githubusercontent.com/38377070/97620471-e8fbef80-1a21-11eb-90d3-1bcbab57da2c.PNG"/>
</p>

Cards couldn't yet be included in the Visual editor in a nice way. I am working on it though. Feel free to open a Issue with suggestions.
To add a card you can simply replace the `center` part in the Code Editor. Be aware though: While you can switch between `none` and `card` without any issues, switching to Bars will override your settings.

For example you could insert a glance card:
```yaml
center:
  type: card
  card:
    type: glance
    entities:
      - sensor.any_Sensor
```
</div>
<br/><br/>

<div id="entity">

## Entity Configuration ⚙️

There are alot of settings you can customize your sensors with:      

| Setting                    | type          | example                      | description  |
| -------------------------- |:-------------:|:----------------------------:| :------------|
| `attribute`                | string        | deferredWatts                | A Sensor can have multiple attributes. If one of them is your desired value to display, add it here. |
| `arrow_color`              | list          | [see below](#colors)         | Color of the arrow depending on the value. See [Value dependent colors](#colors). |
| `calc_excluded`            | boolean       | true                         | If the Item should be excluded from ratio/autarky calculations. |
| `color_threshold`          | number        | 0, -100, 420.69              | Only for the legacy `{bigger, equal, smaller}` color format: the value at which the coloring switches. (default: 0) |
| `consumer`                 | boolean       | true                         | Marks this entity as a power consumer. Negative values contribute to the consumption total used by autarky/ratio bars. |
| `decimals`                 | number        | 0, 2                         | The Number of Decimals shown. (default: 2) |
| `display_abs`              | boolean       | true                         | Display values as absolute (non-negative) numbers. Defaults to `true` when a preset is used. |
| `double_tap_action`        | Action Config | [Configuration](https://www.home-assistant.io/lovelace/actions/#configuration-variables) | Double tap action for item. |
| `entity`                   | string        | sensor.e3dc_grid             | You can specify the entity_id here as well. |
| `hide_arrows`              | bool          | true                         | Toggles the visibility of the *arrows*. |
| `icon`                     | string        | mdi:dishwasher               | Why not change the displayed Icon to any [MDI](https://pictogrammers.com/library/mdi/) one? |
| `icon_color`               | list          | [see below](#colors)         | Color of the icon depending on the value. See [Value dependent colors](#colors). |
| `invert_arrow`             | bool          | true                         | This will change the *arrows* direction to the opposite one. |
| `invert_value`             | bool          | false                        | This will invert the value received from HASS. This affects calculations as well! |
| `name`                     | string        | dishwasher                   | Feel free to change the displayed name of the element. |
| `producer`                 | boolean       | true                         | Marks this entity as a power producer. Positive values contribute to the production total used by autarky/ratio bars. |
| `secondary_info_attribute` | string        | min_temp                     | Requires `secondary_info_entity`. Displays the attribute value instead of the sensor state. |
| `secondary_info_decimals`  | number        | 1                            | Number of decimals for the secondary info value. |
| `secondary_info_entity`    | string        | sensor.e3dc_grid             | entity_id of the secondary info sensor. |
| `secondary_info_replace_name` | bool       | true                         | This will replace the name of the item with the secondary info. |
| `tap_action`               | Action Config | [Configuration](https://www.home-assistant.io/lovelace/actions/#configuration-variables) | Single tap action for item. |
| `threshold`                | number        | 2                            | Ignoring all absolute values smaller than threshold. |
| `unit_of_display`          | string        | *W* , *kW* , *adaptive*      | The Unit the value is displayed in (default: W). Adaptive will show kW for values >= 1kW. |
| `unit_of_measurement`      | string        | *W* , *kW*                   | The Unit of the sensor value. **Should be detected automatically!** |
<p> 

This could look something like:

```yaml
entities:
  - decimals: 2
    display_abs: true
    name: battery
    unit_of_display: W
    consumer: true
    icon: 'mdi:battery-outline'
    producer: true
    entity: sensor.e3dc_battery
    preset: battery
    icon_color:
      - color: red     # below 0
      - value: 0       # exactly 0: default color
      - color: green   # above 0
```

</div>
<br/>

<div id="colors">

## Value dependent colors 🎨

`icon_color` and `arrow_color` take a list of segments which is read like a number line, from low to high values:

- An entry **with** a `value` is a *threshold*. Its optional `color` is used for exactly that value.
- An entry **without** a `value` is a *range*. Its `color` is used for all values between the threshold before it and the threshold after it (or below the first / above the last threshold).

Values and colors not covered by any entry keep the default color.
Thresholds have to be in ascending order.
The value the colors are compared against is the one in your `unit_of_display` (`W` or `kW`; `adaptive` uses the base unit) with `invert_arrow` applied, but before `display_abs`.
Colors can be any CSS color or a Home Assistant theme color like `red`, `amber` or `primary`.

| Setting  | type   | description |
| -------- |:------:| :---------- |
| `color`  | string | The color of this range / threshold. |
| `value`  | number | Makes the entry a threshold at this value. |

For example red below -5, orange at exactly -5, yellow in between, lime at exactly 5 and green above:

```yaml
arrow_color:
  - color: red
  - value: -5
    color: orange
  - color: yellow
  - value: 5
    color: lime
  - color: green
```

Thresholds don't need a color, so you can also just split ranges.
This colors a solar panel red below 100 W, yellow up to 1000 W and green above:

```yaml
icon_color:
  - color: red
  - value: 100
  - color: yellow
  - value: 1000
  - color: green
```

Keep in mind that consumers usually report negative values (that is what sets the arrow direction), so their thresholds are negative as well, e.g. `value: -700` for a consumption of 700 W.

In the visual editor the same list is shown under *Color Settings*: use **+** next to a range to split it with a new threshold.

<details>
<summary>Legacy format</summary>

The old object format still works and is shown as segments in the visual editor. It compares the value against `color_threshold` (default: 0):

```yaml
color_threshold: 0
icon_color:
  bigger: green
  equal: grey
  smaller: red
```

is the same as

```yaml
icon_color:
  - color: red
  - value: 0
    color: grey
  - color: green
```

Once you change the colors in the visual editor, they are saved in the new format.
</details>

</div>
<br/>
<br/>

<div>

## Preset features

The Presets `battery` and `grid` have some additional features which allow some further customization.
For the Battery the icon can display the state of charge and the grid preset can have a small display with power sold and bought from the grid.

<img width="600px" src="https://user-images.githubusercontent.com/38377070/137152436-34753a15-86f9-44c4-ad47-87c35d94bd91.png"/>

If one of those presets is selected there will be additional options in the visual editor.
If you prefer yaml, here are all extra options which can be set per item:

| Setting                     | type          | example                      | description  |
| --------------------------- |:-------------:|:----------------------------:| :------------|
| `battery_percentage_entity` | string        | sensor.xyz                   | Sensor containing the battery charge percentage from 0 to 100 |
| `grid_buy_entity`           | string        | sensor.xyz                   | Sensor containing the imported power from the grid |
| `grid_sell_entity`          | string        | sensor.xyz                   | Sensor containing the sold power towards the grid |

</div>
</div> 

<hr>

<div id="faq">
<h1> FAQs ❓</h1>

### What the heck are these autarky and ratio calculating?
So basically these bar-graphs are nice indicators to show you:
1. the autarky of your home (Home Production like Solar / Home Consumption) 
2. the ratio / share of produced electricity used by the home (The Germans call it `Eigenverbrauchsanteil` 😉)

### kW and kWh is not the Same!
I know... In this case usability is more important and the user has to decide if he is ok with that.

<br/>
</div>

 
<hr>

**If you find a Bug or have some suggestions, let me know <a href="https://github.com/JonahKr/power-distribution-card/issues">here</a>!**

**If you like the card, consider starring it.**
